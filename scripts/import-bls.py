#!/usr/bin/env python3
"""Turn the BLS 4.0 spreadsheet into SQL for public.nutrition_foods (migration 032).

Download "BLS_4_0_Daten_2025_DE.xlsx" from https://www.blsdb.de (BLS-Daten), then:

    pip install openpyxl
    python3 -I scripts/import-bls.py path/to/BLS_4_0_Daten_2025_DE.xlsx supabase/data

This writes bls_foods_01.sql, bls_foods_02.sql, ... with about 1000 foods each,
small enough for the Supabase SQL editor. Every file is an upsert, so running it
again after a BLS update just refreshes the values.

Columns are found by their EuroFIR component code in the header row (e.g.
"ENERCC" for kcal), because the column order may change between releases.
"""

import sys
from pathlib import Path

import openpyxl

# Our column -> EuroFIR component codes to try, in order.
NUTRIENTS = {
    "kcal": ["ENERCC"],
    "protein": ["PROT625", "PROT"],
    "fat": ["FAT"],
    "carbs": ["CHO"],
    "fiber": ["FIBT"],
    "sugar": ["SUGAR"],
    "saturated_fat": ["FASAT"],
    "salt": ["NACL"],
}
ROWS_PER_FILE = 1000


def header_code(cell):
    """The component code a header cell starts with, e.g. "ENERCC" from "ENERCC Energie (kcal)"."""
    if cell is None:
        return None
    text = str(cell).strip()
    return text.split()[0].upper() if text else None


def find_columns(header):
    codes = [header_code(cell) for cell in header]
    columns = {}
    for field, candidates in NUTRIENTS.items():
        for code in candidates:
            if code in codes:
                columns[field] = codes.index(code)
                break
    # Without NACL, salt follows from sodium (mg): salt g = Na mg * 2.5 / 1000.
    if "salt" not in columns and "NA" in codes:
        columns["salt_from_na"] = codes.index("NA")
    return columns


def number(value):
    if value is None or value == "":
        return None
    try:
        return float(str(value).replace(",", "."))
    except ValueError:
        return None


def sql_text(value):
    return "'" + str(value).replace("'", "''") + "'"


def sql_number(value):
    return "NULL" if value is None else repr(round(value, 3))


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    source, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    sheet = openpyxl.load_workbook(source, read_only=True, data_only=True).worksheets[0]
    rows = sheet.iter_rows(values_only=True)
    header = list(next(rows))
    columns = find_columns(header)
    if "kcal" not in columns:
        sys.exit(f"No ENERCC (kcal) column found. Header starts with: {header[:12]}")
    print("Columns:", {field: header[index] for field, index in columns.items()})

    foods = []
    for row in rows:
        code, name = row[0], row[1]
        name_en = row[2] if len(row) > 2 else None
        kcal = number(row[columns["kcal"]])
        if not code or not name or kcal is None:
            continue
        values = {field: number(row[index]) for field, index in columns.items() if field != "salt_from_na"}
        if "salt_from_na" in columns:
            sodium = number(row[columns["salt_from_na"]])
            values["salt"] = None if sodium is None else sodium * 2.5 / 1000
        foods.append((str(code).strip(), str(name).strip()[:200], name_en, values))

    out_dir.mkdir(parents=True, exist_ok=True)
    fields = list(NUTRIENTS)
    for part, start in enumerate(range(0, len(foods), ROWS_PER_FILE), start=1):
        lines = []
        for code, name, name_en, values in foods[start : start + ROWS_PER_FILE]:
            cells = [sql_text(code), sql_text(name), "NULL" if not name_en else sql_text(str(name_en).strip())]
            cells += [sql_number(values.get(field)) for field in fields]
            lines.append("  (" + ", ".join(cells) + ")")
        updates = ", ".join(f"{field} = EXCLUDED.{field}" for field in ["name", "name_en", *fields])
        sql = (
            "-- Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 – Deutsche Nährstoffdatenbank.\n"
            "-- Karlsruhe. DOI: 10.25826/Data20251217-134202-0. Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).\n"
            "-- Auszug: Energie und sieben Nährwerte pro 100 g, erzeugt mit scripts/import-bls.py.\n"
            f"INSERT INTO public.nutrition_foods (code, name, name_en, {', '.join(fields)}) VALUES\n"
            + ",\n".join(lines)
            + f"\nON CONFLICT (code) DO UPDATE SET {updates};\n"
        )
        path = out_dir / f"bls_foods_{part:02d}.sql"
        path.write_text(sql, encoding="utf-8")
        print(f"{path}: {len(lines)} foods")
    print(f"{len(foods)} foods in total")


if __name__ == "__main__":
    main()
