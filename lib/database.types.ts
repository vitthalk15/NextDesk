export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      certifications: {
        Row: {
          created_at: string
          credential_url: string | null
          expiry_date: string | null
          id: string
          issue_date: string | null
          issuer: string | null
          name: string
          sort_order: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          credential_url?: string | null
          expiry_date?: string | null
          id?: string
          issue_date?: string | null
          issuer?: string | null
          name: string
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          credential_url?: string | null
          expiry_date?: string | null
          id?: string
          issue_date?: string | null
          issuer?: string | null
          name?: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      educations: {
        Row: {
          created_at: string
          degree: string | null
          description: string | null
          end_date: string | null
          field_of_study: string | null
          id: string
          institution: string
          sort_order: number
          start_date: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          degree?: string | null
          description?: string | null
          end_date?: string | null
          field_of_study?: string | null
          id?: string
          institution: string
          sort_order?: number
          start_date?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          degree?: string | null
          description?: string | null
          end_date?: string | null
          field_of_study?: string | null
          id?: string
          institution?: string
          sort_order?: number
          start_date?: string | null
          updated_at?: string
          user_id: string
        }
        Relationships: []
      }
      job_platform_caches: {
        Row: {
          last_fetched_at: string
          platform: string
          profile_updated_at: string
          result_count: number
          user_id: string
        }
        Insert: {
          last_fetched_at?: string
          platform: string
          profile_updated_at?: string
          result_count?: number
          user_id: string
        }
        Update: {
          last_fetched_at?: string
          platform?: string
          profile_updated_at?: string
          result_count?: number
          user_id?: string
        }
        Relationships: []
      }
      jobs: {
        Row: {
          applied_status: string
          company: string
          company_logo: string | null
          created_at: string
          description: string | null
          experience_level: string | null
          fetched_at: string
          id: string
          job_type: string | null
          job_url: string
          location: string | null
          match_score: number
          platform: string
          salary: string | null
          saved_status: boolean
          source_url: string | null
          tags: Json
          title: string
          user_id: string
        }
        Insert: {
          applied_status?: string
          company: string
          company_logo?: string | null
          created_at?: string
          description?: string | null
          experience_level?: string | null
          fetched_at?: string
          id?: string
          job_type?: string | null
          job_url: string
          location?: string | null
          match_score?: number
          platform: string
          salary?: string | null
          saved_status?: boolean
          source_url?: string | null
          tags?: Json
          title: string
          user_id: string
        }
        Update: {
          applied_status?: string
          company?: string
          company_logo?: string | null
          created_at?: string
          description?: string | null
          experience_level?: string | null
          fetched_at?: string
          id?: string
          job_type?: string | null
          job_url?: string
          location?: string | null
          match_score?: number
          platform?: string
          salary?: string | null
          saved_status?: boolean
          source_url?: string | null
          tags?: Json
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          active_resume_id: string | null
          additional_links: Json
          avatar_url: string | null
          awards: string[]
          certifications: Json
          created_at: string
          education: Json
          email: string | null
          full_name: string | null
          github_url: string | null
          headline: string | null
          id: string
          languages: string[]
          linkedin_url: string | null
          links: Json
          location: string | null
          onboarding_completed: boolean
          onboarding_completed_at: string | null
          other_details: string | null
          phone: string | null
          professional_summary: string | null
          projects: Json
          skills: string[]
          summary: string | null
          updated_at: string
          website_url: string | null
          work_experience: Json
        }
        Insert: {
          active_resume_id?: string | null
          additional_links?: Json
          avatar_url?: string | null
          awards?: string[]
          certifications?: Json
          created_at?: string
          education?: Json
          email?: string | null
          full_name?: string | null
          github_url?: string | null
          headline?: string | null
          id: string
          languages?: string[]
          linkedin_url?: string | null
          links?: Json
          location?: string | null
          onboarding_completed?: boolean
          onboarding_completed_at?: string | null
          other_details?: string | null
          phone?: string | null
          professional_summary?: string | null
          projects?: Json
          skills?: string[]
          summary?: string | null
          updated_at?: string
          website_url?: string | null
          work_experience?: Json
        }
        Update: {
          active_resume_id?: string | null
          additional_links?: Json
          avatar_url?: string | null
          awards?: string[]
          certifications?: Json
          created_at?: string
          education?: Json
          email?: string | null
          full_name?: string | null
          github_url?: string | null
          headline?: string | null
          id?: string
          languages?: string[]
          linkedin_url?: string | null
          links?: Json
          location?: string | null
          onboarding_completed?: boolean
          onboarding_completed_at?: string | null
          other_details?: string | null
          phone?: string | null
          professional_summary?: string | null
          projects?: Json
          skills?: string[]
          summary?: string | null
          updated_at?: string
          website_url?: string | null
          work_experience?: Json
        }
        Relationships: [
          {
            foreignKeyName: "profiles_active_resume_id_fkey"
            columns: ["active_resume_id"]
            isOneToOne: false
            referencedRelation: "resumes"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          created_at: string
          description: string | null
          end_date: string | null
          id: string
          name: string
          sort_order: number
          start_date: string | null
          technologies: string[]
          updated_at: string
          url: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          name: string
          sort_order?: number
          start_date?: string | null
          technologies?: string[]
          updated_at?: string
          url?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          name?: string
          sort_order?: number
          start_date?: string | null
          technologies?: string[]
          updated_at?: string
          url?: string | null
          user_id?: string
        }
        Relationships: []
      }
      resumes: {
        Row: {
          created_at: string
          deleted_at: string | null
          file_name: string
          file_size: number
          id: string
          is_primary: boolean
          mime_type: string
          parse_attempt_token: string | null
          parse_error: string | null
          parse_lease_expires_at: string | null
          parse_profile_baseline_at: string | null
          parse_status: string
          parsed_at: string | null
          parsed_data: Json
          raw_text: string | null
          storage_path: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          file_name: string
          file_size: number
          id?: string
          is_primary?: boolean
          mime_type: string
          parse_attempt_token?: string | null
          parse_error?: string | null
          parse_lease_expires_at?: string | null
          parse_profile_baseline_at?: string | null
          parse_status?: string
          parsed_at?: string | null
          parsed_data?: Json
          raw_text?: string | null
          storage_path: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          file_name?: string
          file_size?: number
          id?: string
          is_primary?: boolean
          mime_type?: string
          parse_attempt_token?: string | null
          parse_error?: string | null
          parse_lease_expires_at?: string | null
          parse_profile_baseline_at?: string | null
          parse_status?: string
          parsed_at?: string | null
          parsed_data?: Json
          raw_text?: string | null
          storage_path?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      skills: {
        Row: {
          category: string | null
          created_at: string
          id: string
          name: string
          sort_order: number
          updated_at: string
          user_id: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      work_experiences: {
        Row: {
          company: string
          created_at: string
          end_date: string | null
          id: string
          is_current: boolean
          responsibilities: string[]
          sort_order: number
          start_date: string | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          company: string
          created_at?: string
          end_date?: string | null
          id?: string
          is_current?: boolean
          responsibilities?: string[]
          sort_order?: number
          start_date?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          company?: string
          created_at?: string
          end_date?: string | null
          id?: string
          is_current?: boolean
          responsibilities?: string[]
          sort_order?: number
          start_date?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admit_resume_upload: {
        Args: {
          p_attempt_token: string
          p_file_name: string
          p_file_size: number
          p_lease_seconds?: number
          p_mime_type: string
          p_storage_path: string
        }
        Returns: {
          active_file_name: string
          active_lease_expires_at: string
          active_resume_id: string
          admitted: boolean
          file_name: string
          resume_id: string
        }[]
      }
      claim_resume_parse_attempt: {
        Args: {
          p_attempt_token: string
          p_lease_seconds?: number
          p_resume_id: string
        }
        Returns: {
          file_name: string
          id: string
          mime_type: string
          raw_text: string
          storage_path: string
        }[]
      }
      fail_resume_parse_attempt: {
        Args: { p_attempt_token: string; p_error: string; p_resume_id: string }
        Returns: boolean
      }
      finalize_resume_deletion: {
        Args: { p_resume_id: string }
        Returns: boolean
      }
      get_onboarding_gate_status: {
        Args: never
        Returns: {
          active_pending_file_name: string
          active_pending_id: string
          active_pending_lease_expires_at: string
          failed_error: string
          failed_file_name: string
          failed_id: string
          onboarding_completed: boolean
          resume_count: number
        }[]
      }
      mark_resume_for_deletion: {
        Args: { p_resume_id: string }
        Returns: {
          marked: boolean
          storage_path: string
        }[]
      }
      replace_user_certifications: {
        Args: { p_items: Json }
        Returns: Database["public"]["Tables"]["certifications"]["Row"][]
      }
      replace_user_educations: {
        Args: { p_items: Json }
        Returns: Database["public"]["Tables"]["educations"]["Row"][]
      }
      replace_user_projects: {
        Args: { p_items: Json }
        Returns: Database["public"]["Tables"]["projects"]["Row"][]
      }
      replace_user_skills: {
        Args: { p_items: Json }
        Returns: Database["public"]["Tables"]["skills"]["Row"][]
      }
      replace_user_work_experiences: {
        Args: { p_items: Json }
        Returns: Database["public"]["Tables"]["work_experiences"]["Row"][]
      }
      save_parsed_resume_import: {
        Args: {
          p_attempt_token: string
          p_certifications: Json
          p_educations: Json
          p_parsed_data: Json
          p_profile: Json
          p_projects: Json
          p_raw_text: string
          p_resume_id: string
          p_skills: Json
          p_work_experiences: Json
        }
        Returns: undefined
      }
      save_resume_extracted_text: {
        Args: {
          p_attempt_token: string
          p_raw_text: string
          p_resume_id: string
        }
        Returns: boolean
      }
      consume_brave_search_budget: {
        Args: {
          p_global_limit?: number
          p_user_limit?: number
          p_window_seconds?: number
        }
        Returns: {
          allowed: boolean
          global_remaining: number
          limit_scope: string | null
          retry_after_seconds: number
          user_remaining: number
        }[]
      }
      set_primary_resume: { Args: { p_resume_id: string }; Returns: undefined }
      upsert_discovered_jobs: {
        Args: {
          p_fetched_at: string
          p_jobs: Json
          p_profile_updated_at?: string
          p_refreshed_platforms: string[]
        }
        Returns: number
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
