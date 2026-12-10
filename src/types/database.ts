// Database Types
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          email: string;
          // Shown on shared recipes ("Geteilt von …"). Added in migration 011.
          display_name: string | null;
          // Household the app shows; null means the personal one. Migration 030.
          active_household_id?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          email: string;
          display_name?: string | null;
          active_household_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          display_name?: string | null;
          active_household_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      recipes: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          ingredients: string;
          preparation_steps: string | null;
          source_url: string | null;
          prep_time: string | null;
          calories: number | null;
          protein: number | null;
          carbs: number | null;
          fats: number | null;
          serving_size: number;
          image_url: string | null;
          is_public: boolean;
          // Secret id of the share link (/r/<share_id>); null when not shared. Migration 011.
          share_id: string | null;
          // Own 1–5 star rating, null when not rated. Migration 012.
          rating: number | null;
          // AI-estimated facts for the "Ausgewogenheit" score (src/lib/balance.ts);
          // validate with parseRecipeBalance before use. Migration 022.
          balance?: Json | null;
          // AI extras: equipment, tips, times, allergens, per-line data (src/lib/recipe-details.ts);
          // validate with parseRecipeDetails before use. Migration 028.
          details?: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          ingredients: string;
          preparation_steps?: string | null;
          source_url?: string | null;
          prep_time?: string | null;
          calories?: number | null;
          protein?: number | null;
          carbs?: number | null;
          fats?: number | null;
          serving_size?: number;
          image_url?: string | null;
          is_public?: boolean;
          share_id?: string | null;
          rating?: number | null;
          balance?: Json | null;
          details?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          ingredients?: string;
          preparation_steps?: string | null;
          source_url?: string | null;
          prep_time?: string | null;
          calories?: number | null;
          protein?: number | null;
          carbs?: number | null;
          fats?: number | null;
          serving_size?: number;
          image_url?: string | null;
          is_public?: boolean;
          share_id?: string | null;
          rating?: number | null;
          balance?: Json | null;
          details?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      // Nutrient values per 100 g from the BLS 4.0, read-only. Migration 032.
      nutrition_foods: {
        Row: {
          code: string;
          name: string;
          name_en: string | null;
          kcal: number;
          protein: number | null;
          fat: number | null;
          carbs: number | null;
          fiber: number | null;
          sugar: number | null;
          saturated_fat: number | null;
          salt: number | null;
        };
        Insert: {
          code: string;
          name: string;
          name_en?: string | null;
          kcal: number;
          protein?: number | null;
          fat?: number | null;
          carbs?: number | null;
          fiber?: number | null;
          sugar?: number | null;
          saturated_fat?: number | null;
          salt?: number | null;
        };
        Update: Partial<Database["public"]["Tables"]["nutrition_foods"]["Insert"]>;
        Relationships: [];
      };
      // Text an import was read from, private to the owner. Migration 028.
      recipe_sources: {
        Row: {
          recipe_id: string;
          user_id: string;
          content: string;
          created_at: string;
        };
        Insert: {
          recipe_id: string;
          user_id: string;
          content: string;
          created_at?: string;
        };
        Update: {
          recipe_id?: string;
          user_id?: string;
          content?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      recipe_tags: {
        Row: {
          id: string;
          recipe_id: string;
          tag_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          recipe_id: string;
          tag_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          recipe_id?: string;
          tag_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      tags: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      meal_plans: {
        Row: {
          id: string;
          // Who created the plan; null once their account is gone. Migration 030.
          user_id: string | null;
          // One plan per household and week. Migration 030.
          household_id?: string;
          week_start_date: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          household_id?: string;
          week_start_date: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          household_id?: string;
          week_start_date?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      planned_meals: {
        Row: {
          id: string;
          meal_plan_id: string;
          // Null for a meal without a recipe, e.g. eating out. Migration 020.
          recipe_id: string | null;
          day_of_week: number;
          meal_type: "breakfast" | "lunch" | "dinner" | "snack" | "extra";
          serving_size: number;
          created_at: string;
          // What a meal without a recipe was, e.g. "Auswärts". Migration 020.
          label?: string | null;
          // Calories entered by hand for a meal without a recipe. Migration 020.
          calories?: number | null;
        };
        Insert: {
          id?: string;
          meal_plan_id: string;
          recipe_id?: string | null;
          day_of_week: number;
          meal_type: "breakfast" | "lunch" | "dinner" | "snack" | "extra";
          serving_size?: number;
          created_at?: string;
          label?: string | null;
          calories?: number | null;
        };
        Update: {
          id?: string;
          meal_plan_id?: string;
          recipe_id?: string | null;
          day_of_week?: number;
          meal_type?: "breakfast" | "lunch" | "dinner" | "snack" | "extra";
          serving_size?: number;
          created_at?: string;
          label?: string | null;
          calories?: number | null;
        };
        Relationships: [];
      };
      user_preferences: {
        Row: {
          id: string;
          user_id: string;
          protein_target: number;
          calories_target: number;
          carbs_target: number;
          fats_target: number;
          protein_target_enabled: boolean;
          calories_target_enabled: boolean;
          carbs_target_enabled: boolean;
          fats_target_enabled: boolean;
          show_nutrition: boolean;
          // Shows the "Ausgewogenheit" score. Migration 022.
          show_balance?: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          protein_target?: number;
          calories_target?: number;
          carbs_target?: number;
          fats_target?: number;
          protein_target_enabled?: boolean;
          calories_target_enabled?: boolean;
          carbs_target_enabled?: boolean;
          fats_target_enabled?: boolean;
          show_nutrition?: boolean;
          show_balance?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          protein_target?: number;
          calories_target?: number;
          carbs_target?: number;
          fats_target?: number;
          protein_target_enabled?: boolean;
          calories_target_enabled?: boolean;
          carbs_target_enabled?: boolean;
          fats_target_enabled?: boolean;
          show_nutrition?: boolean;
          show_balance?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      food_items: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          is_plant: boolean;
          is_legume: boolean;
          is_fermented: boolean;
          is_whole_grain: boolean;
          has_added_sugar: boolean;
          is_processed: boolean;
          color: FoodColor | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          is_plant?: boolean;
          is_legume?: boolean;
          is_fermented?: boolean;
          is_whole_grain?: boolean;
          has_added_sugar?: boolean;
          is_processed?: boolean;
          color?: FoodColor | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          is_plant?: boolean;
          is_legume?: boolean;
          is_fermented?: boolean;
          is_whole_grain?: boolean;
          has_added_sugar?: boolean;
          is_processed?: boolean;
          color?: FoodColor | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      recipe_ingredients: {
        Row: {
          id: string;
          recipe_id: string;
          food_item_id: string;
          quantity: number;
          unit: string | null;
          display_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          recipe_id: string;
          food_item_id: string;
          quantity?: number;
          unit?: string | null;
          display_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          recipe_id?: string;
          food_item_id?: string;
          quantity?: number;
          unit?: string | null;
          display_order?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      health_targets: {
        Row: {
          id: string;
          user_id: string;
          plant_diversity_target: number;
          fermented_min: number;
          fermented_max: number;
          legume_min: number;
          legume_max: number;
          whole_grain_target_pct: number;
          added_sugar_max_meals: number;
          unprocessed_target_pct: number;
          color_diversity_target: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          plant_diversity_target?: number;
          fermented_min?: number;
          fermented_max?: number;
          legume_min?: number;
          legume_max?: number;
          whole_grain_target_pct?: number;
          added_sugar_max_meals?: number;
          unprocessed_target_pct?: number;
          color_diversity_target?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          plant_diversity_target?: number;
          fermented_min?: number;
          fermented_max?: number;
          legume_min?: number;
          legume_max?: number;
          whole_grain_target_pct?: number;
          added_sugar_max_meals?: number;
          unprocessed_target_pct?: number;
          color_diversity_target?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      pantry_staples: {
        Row: {
          id: string;
          // Who added it; null once their account is gone. Migration 031.
          user_id: string | null;
          // Staples belong to a household. Migration 031.
          household_id?: string;
          name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          household_id?: string;
          name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          household_id?: string;
          name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      feedback: {
        Row: {
          id: string;
          user_id: string | null;
          category: FeedbackCategory;
          message: string;
          context: string | null;
          user_agent: string | null;
          status: 'new' | 'seen' | 'done';
          // Set by the triage task, never by the app (a trigger clears them on insert). Migration 018.
          issue_number: number | null;
          reward_size: FeedbackRewardSize | 'none' | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          category?: FeedbackCategory;
          message: string;
          context?: string | null;
          user_agent?: string | null;
          status?: 'new' | 'seen' | 'done';
          issue_number?: number | null;
          reward_size?: FeedbackRewardSize | 'none' | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          category?: FeedbackCategory;
          message?: string;
          context?: string | null;
          user_agent?: string | null;
          status?: 'new' | 'seen' | 'done';
          issue_number?: number | null;
          reward_size?: FeedbackRewardSize | 'none' | null;
          created_at?: string;
        };
        Relationships: [];
      };
      // "Was ist neu?" entries, read by everyone signed in. Migration 013.
      changelog: {
        Row: {
          id: string;
          released_on: string;
          title: string;
          description: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          released_on?: string;
          title: string;
          description?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          released_on?: string;
          title?: string;
          description?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      // Launch waitlist with double opt-in; server (service role) only. Migration 015.
      waitlist: {
        Row: {
          id: string;
          email: string;
          token: string;
          consent_text: string;
          confirmed_at: string | null;
          last_mail_sent_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          email: string;
          token?: string;
          consent_text: string;
          confirmed_at?: string | null;
          last_mail_sent_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          token?: string;
          consent_text?: string;
          confirmed_at?: string | null;
          last_mail_sent_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      // Premium days for implemented feedback; written only by grant_feedback_reward,
      // users can read their own rows. Migration 017.
      feedback_rewards: {
        Row: {
          id: string;
          user_id: string;
          feedback_id: string | null;
          category: FeedbackCategory;
          size: FeedbackRewardSize;
          days: number;
          note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          feedback_id?: string | null;
          category: FeedbackCategory;
          size: FeedbackRewardSize;
          days: number;
          note?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          feedback_id?: string | null;
          category?: FeedbackCategory;
          size?: FeedbackRewardSize;
          days?: number;
          note?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      // Written only by consume_ai_quota; users can read their own rows. Migration 010.
      ai_usage: {
        Row: {
          user_id: string;
          usage_date: string;
          request_count: number;
        };
        Insert: {
          user_id: string;
          usage_date?: string;
          request_count?: number;
        };
        Update: {
          user_id?: string;
          usage_date?: string;
          request_count?: number;
        };
        Relationships: [];
      };
      // Personal (personal_for set) or shared; written only through the household
      // functions below. Migration 030.
      households: {
        Row: {
          id: string;
          name: string | null;
          personal_for: string | null;
          default_servings: number | null;
          invite_token: string | null;
          invite_expires_at: string | null;
          // Shared list settings. Migration 031.
          shopping_hide_basics?: boolean;
          shopping_section_order?: string[];
          created_at: string;
        };
        Insert: {
          id?: string;
          name?: string | null;
          personal_for?: string | null;
          default_servings?: number | null;
          invite_token?: string | null;
          invite_expires_at?: string | null;
          shopping_hide_basics?: boolean;
          shopping_section_order?: string[];
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string | null;
          personal_for?: string | null;
          default_servings?: number | null;
          invite_token?: string | null;
          invite_expires_at?: string | null;
          shopping_hide_basics?: boolean;
          shopping_section_order?: string[];
          created_at?: string;
        };
        Relationships: [];
      };
      // Checked, removed and left-off entries of a household's weekly shopping
      // list. Rows are only added and removed. Migration 031.
      shopping_marks: {
        Row: {
          id: string;
          household_id: string;
          week_start_date: string;
          kind: ShoppingMarkKind;
          item_key: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          household_id: string;
          week_start_date: string;
          kind: ShoppingMarkKind;
          item_key: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          household_id?: string;
          week_start_date?: string;
          kind?: ShoppingMarkKind;
          item_key?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      // Own items (no week) and a recipe's ingredients put on one week's list
      // (extras). Migration 031.
      shopping_items: {
        Row: {
          id: string;
          household_id: string;
          week_start_date: string | null;
          kind: "custom" | "extra";
          label: string;
          amount: string | null;
          lines: Json | null;
          multiplier: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          household_id: string;
          week_start_date?: string | null;
          kind: "custom" | "extra";
          label: string;
          amount?: string | null;
          lines?: Json | null;
          multiplier?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          household_id?: string;
          week_start_date?: string | null;
          kind?: "custom" | "extra";
          label?: string;
          amount?: string | null;
          lines?: Json | null;
          multiplier?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      household_members: {
        Row: {
          household_id: string;
          user_id: string;
          role: HouseholdRole;
          joined_at: string;
        };
        Insert: {
          household_id: string;
          user_id: string;
          role?: HouseholdRole;
          joined_at?: string;
        };
        Update: {
          household_id?: string;
          user_id?: string;
          role?: HouseholdRole;
          joined_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      // Food candidates per search term (term_index is 0-based). Migration 032.
      search_nutrition_foods: {
        Args: { terms: string[]; per_term?: number };
        Returns: Array<{
          term_index: number;
          code: string;
          name: string;
          kcal: number;
          protein: number | null;
          fat: number | null;
          carbs: number | null;
          score: number;
        }>;
      };
      consume_ai_quota: {
        Args: { daily_limit: number };
        Returns: boolean;
      };
      grant_feedback_reward: {
        Args: { p_feedback_id: string; p_size: FeedbackRewardSize; p_note?: string | null };
        Returns: number;
      };
      // Both return the recipe's balance facts too since migration 025, and its details since 028.
      get_shared_recipe: {
        Args: { p_share_id: string };
        Returns: Json;
      };
      discover_recipes: {
        Args: { p_search?: string | null; p_limit?: number };
        Returns: Json;
      };
      // Households, migration 030. Errors are raised with the reason as message,
      // e.g. "household_limit_reached" (see src/lib/households.ts).
      get_my_households: {
        Args: Record<string, never>;
        Returns: Json;
      };
      create_household: {
        Args: { p_name: string };
        Returns: string;
      };
      preview_household_invite: {
        Args: { p_token: string };
        Returns: Json;
      };
      join_household: {
        Args: { p_token: string };
        Returns: string;
      };
      get_household_invite: {
        Args: { p_household_id: string; p_reset?: boolean };
        Returns: Json;
      };
      leave_household: {
        Args: { p_household_id: string };
        Returns: undefined;
      };
      remove_household_member: {
        Args: { p_household_id: string; p_user_id: string };
        Returns: undefined;
      };
      rename_household: {
        Args: { p_household_id: string; p_name: string };
        Returns: undefined;
      };
      set_household_servings: {
        Args: { p_household_id: string; p_servings: number | null };
        Returns: undefined;
      };
      delete_household: {
        Args: { p_household_id: string };
        Returns: undefined;
      };
      set_active_household: {
        Args: { p_household_id: string | null };
        Returns: undefined;
      };
      household_recipes: {
        Args: { p_household_id: string };
        Returns: Json;
      };
      // Migration 031; null leaves a setting unchanged.
      set_shopping_settings: {
        Args: { p_household_id: string; p_hide_basics?: boolean | null; p_section_order?: string[] | null };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

// Application Types
export type Recipe = Database['public']['Tables']['recipes']['Row'];
export type ChangelogEntry = Database['public']['Tables']['changelog']['Row'];
export type MealPlan = Database['public']['Tables']['meal_plans']['Row'];
export type PlannedMeal = Database['public']['Tables']['planned_meals']['Row'];
export type Tag = Database['public']['Tables']['tags']['Row'];
export type UserPreferences = Database['public']['Tables']['user_preferences']['Row'];
export type FoodItem = Database['public']['Tables']['food_items']['Row'];
export type RecipeIngredient = Database['public']['Tables']['recipe_ingredients']['Row'];
export type HealthTargets = Database['public']['Tables']['health_targets']['Row'];
export type PantryStaple = Database['public']['Tables']['pantry_staples']['Row'];
export type Feedback = Database['public']['Tables']['feedback']['Row'];
export type FeedbackReward = Database['public']['Tables']['feedback_rewards']['Row'];

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'extra';
export type FoodColor = 'red' | 'yellow' | 'green' | 'purple' | 'brown';
export type FeedbackCategory = 'bug' | 'idea' | 'other';
export type FeedbackRewardSize = 'small' | 'medium' | 'large';
export type HouseholdRole = 'owner' | 'member';
export type ShoppingMarkKind = 'checked' | 'removed' | 'excluded_recipe';

export type NutritionValues = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

export type ShoppingListItem = {
  ingredient: string;
  quantity: number;
  unit: string;
  // Name as written in the first recipe that uses it, e.g. "Rote Linsen".
  label?: string;
  // Names of the planned recipes that need this item.
  sources?: string[];
  // Further amounts of the same item in units that don't convert, e.g. "100 g"
  // next to "2 Stück".
  also?: Array<{ quantity: number; unit: string }>;
};
