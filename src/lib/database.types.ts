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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string
          actor: string | null
          created_at: string
          detail: Json | null
          id: string
          salon_id: string | null
        }
        Insert: {
          action: string
          actor?: string | null
          created_at?: string
          detail?: Json | null
          id?: string
          salon_id?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          created_at?: string
          detail?: Json | null
          id?: string
          salon_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_actor_fkey"
            columns: ["actor"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_dashboard_insights: {
        Row: {
          created_at: string
          date: string
          model: string | null
          payload: Json
          refresh_count: number
          salon_id: string
        }
        Insert: {
          created_at?: string
          date: string
          model?: string | null
          payload: Json
          refresh_count?: number
          salon_id: string
        }
        Update: {
          created_at?: string
          date?: string
          model?: string | null
          payload?: Json
          refresh_count?: number
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_dashboard_insights_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_deposits: {
        Row: {
          amount: number
          appointment_id: string | null
          auto_settled: boolean
          cancel_hours: number
          cash_tx_id: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          id: string
          payment_method: string
          salon_id: string
          settled_at: string | null
          status: string
        }
        Insert: {
          amount: number
          appointment_id?: string | null
          auto_settled?: boolean
          cancel_hours: number
          cash_tx_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          payment_method: string
          salon_id: string
          settled_at?: string | null
          status?: string
        }
        Update: {
          amount?: number
          appointment_id?: string | null
          auto_settled?: boolean
          cancel_hours?: number
          cash_tx_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          payment_method?: string
          salon_id?: string
          settled_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_deposits_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_deposits_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_deposits_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_segments: {
        Row: {
          appointment_id: string
          ends_at: string
          id: string
          member_id: string
          salon_id: string
          starts_at: string
        }
        Insert: {
          appointment_id: string
          ends_at: string
          id?: string
          member_id: string
          salon_id: string
          starts_at: string
        }
        Update: {
          appointment_id?: string
          ends_at?: string
          id?: string
          member_id?: string
          salon_id?: string
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_segments_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_segments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_segments_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_services: {
        Row: {
          covered_by: string | null
          appointment_id: string
          campaign_id: string | null
          commission_amount: number
          commission_percent: number
          duration_min: number
          id: string
          name: string
          original_price: number | null
          price: number
          salon_id: string
          service_id: string | null
        }
        Insert: {
          covered_by?: string | null
          appointment_id: string
          campaign_id?: string | null
          commission_amount?: number
          commission_percent?: number
          duration_min: number
          id?: string
          name: string
          original_price?: number | null
          price: number
          salon_id: string
          service_id?: string | null
        }
        Update: {
          covered_by?: string | null
          appointment_id?: string
          campaign_id?: string | null
          commission_amount?: number
          commission_percent?: number
          duration_min?: number
          id?: string
          name?: string
          original_price?: number | null
          price?: number
          salon_id?: string
          service_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "appointment_services_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_services_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_services_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_waitlist: {
        Row: {
          client_id: string
          created_at: string
          id: string
          member_id: string | null
          notes: string | null
          preferred_date: string
          salon_id: string
          service_ids: string[]
          status: string
        }
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          member_id?: string | null
          notes?: string | null
          preferred_date: string
          salon_id: string
          service_ids?: string[]
          status?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          member_id?: string | null
          notes?: string | null
          preferred_date?: string
          salon_id?: string
          service_ids?: string[]
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_waitlist_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_waitlist_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_waitlist_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          arrived_at: string | null
          finished_at: string | null
          started_at: string | null
          covered_amount: number
          client_id: string | null
          created_at: string
          created_by: string | null
          ends_at: string
          home_address: string | null
          home_quote_at: string | null
          id: string
          inspiration_gallery_ids: string[]
          member_id: string
          notes: string | null
          payment_method: string | null
          reminder_sent_at: string | null
          salon_id: string
          service_mode: string
          source: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          total_price: number
          travel_fee: number
          travel_km: number | null
          travel_minutes: number | null
          updated_at: string
        }
        Insert: {
          arrived_at?: string | null
          finished_at?: string | null
          started_at?: string | null
          covered_amount?: number
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at: string
          home_address?: string | null
          home_quote_at?: string | null
          id?: string
          inspiration_gallery_ids?: string[]
          member_id: string
          notes?: string | null
          payment_method?: string | null
          reminder_sent_at?: string | null
          salon_id: string
          service_mode?: string
          source?: string
          starts_at: string
          status?: Database["public"]["Enums"]["appointment_status"]
          total_price?: number
          travel_fee?: number
          travel_km?: number | null
          travel_minutes?: number | null
          updated_at?: string
        }
        Update: {
          arrived_at?: string | null
          finished_at?: string | null
          started_at?: string | null
          covered_amount?: number
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string
          home_address?: string | null
          home_quote_at?: string | null
          id?: string
          inspiration_gallery_ids?: string[]
          member_id?: string
          notes?: string | null
          payment_method?: string | null
          reminder_sent_at?: string | null
          salon_id?: string
          service_mode?: string
          source?: string
          starts_at?: string
          status?: Database["public"]["Enums"]["appointment_status"]
          total_price?: number
          travel_fee?: number
          travel_km?: number | null
          travel_minutes?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_posts: {
        Row: {
          body: string
          category: string
          created_at: string
          created_by: string | null
          excerpt: string
          id: string
          is_published: boolean
          published_at: string
          read_minutes: number
          slug: string
          title: string
          updated_at: string
        }
        Insert: {
          body: string
          category: string
          created_at?: string
          created_by?: string | null
          excerpt: string
          id?: string
          is_published?: boolean
          published_at?: string
          read_minutes?: number
          slug: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          category?: string
          created_at?: string
          created_by?: string | null
          excerpt?: string
          id?: string
          is_published?: boolean
          published_at?: string
          read_minutes?: number
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blog_posts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_services: {
        Row: {
          campaign_id: string
          salon_id: string
          service_id: string
        }
        Insert: {
          campaign_id: string
          salon_id: string
          service_id: string
        }
        Update: {
          campaign_id?: string
          salon_id?: string
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_services_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_services_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          created_at: string
          discount_percent: number
          ends_on: string | null
          id: string
          is_active: boolean
          name: string
          salon_id: string
          scope: string
          starts_on: string | null
        }
        Insert: {
          created_at?: string
          discount_percent: number
          ends_on?: string | null
          id?: string
          is_active?: boolean
          name: string
          salon_id: string
          scope?: string
          starts_on?: string | null
        }
        Update: {
          created_at?: string
          discount_percent?: number
          ends_on?: string | null
          id?: string
          is_active?: boolean
          name?: string
          salon_id?: string
          scope?: string
          starts_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_sessions: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          closing_amount: number | null
          difference: number | null
          expected_amount: number | null
          id: string
          notes: string | null
          opened_at: string
          opened_by: string | null
          opening_amount: number
          salon_id: string
        }
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          closing_amount?: number | null
          difference?: number | null
          expected_amount?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opened_by?: string | null
          opening_amount?: number
          salon_id: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          closing_amount?: number | null
          difference?: number | null
          expected_amount?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opened_by?: string | null
          opening_amount?: number
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_sessions_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_sessions_opened_by_fkey"
            columns: ["opened_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_sessions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_transactions: {
        Row: {
          amount: number
          appointment_id: string | null
          category: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          member_id: string | null
          payment_method: string | null
          salon_id: string
          session_id: string | null
          type: Database["public"]["Enums"]["cash_tx_type"]
        }
        Insert: {
          amount: number
          appointment_id?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          member_id?: string | null
          payment_method?: string | null
          salon_id: string
          session_id?: string | null
          type: Database["public"]["Enums"]["cash_tx_type"]
        }
        Update: {
          amount?: number
          appointment_id?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          member_id?: string | null
          payment_method?: string | null
          salon_id?: string
          session_id?: string | null
          type?: Database["public"]["Enums"]["cash_tx_type"]
        }
        Relationships: [
          {
            foreignKeyName: "cash_transactions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_transactions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_transactions_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_transactions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_transactions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      client_allergies: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          category: string
          client_id: string
          created_at: string
          created_by: string | null
          id: string
          noticed_on: string | null
          reaction: string | null
          salon_id: string
          severity: string
          substance: string
        }
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          category?: string
          client_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          noticed_on?: string | null
          reaction?: string | null
          salon_id: string
          severity?: string
          substance: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          category?: string
          client_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          noticed_on?: string | null
          reaction?: string | null
          salon_id?: string
          severity?: string
          substance?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_allergies_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_allergies_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      client_anamnesis: {
        Row: {
          allergies: string | null
          client_id: string
          consent_at: string | null
          consent_given: boolean
          consent_name: string | null
          general_notes: string | null
          has_cancer_treatment: boolean
          has_coagulation_issue: boolean
          has_diabetes: boolean
          has_epilepsy: boolean
          has_heart_condition: boolean
          has_hypertension: boolean
          has_thyroid: boolean
          is_breastfeeding: boolean
          is_pregnant: boolean
          medications: string | null
          recent_procedures: string | null
          salon_id: string
          skin_hair_notes: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          allergies?: string | null
          client_id: string
          consent_at?: string | null
          consent_given?: boolean
          consent_name?: string | null
          general_notes?: string | null
          has_cancer_treatment?: boolean
          has_coagulation_issue?: boolean
          has_diabetes?: boolean
          has_epilepsy?: boolean
          has_heart_condition?: boolean
          has_hypertension?: boolean
          has_thyroid?: boolean
          is_breastfeeding?: boolean
          is_pregnant?: boolean
          medications?: string | null
          recent_procedures?: string | null
          salon_id: string
          skin_hair_notes?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allergies?: string | null
          client_id?: string
          consent_at?: string | null
          consent_given?: boolean
          consent_name?: string | null
          general_notes?: string | null
          has_cancer_treatment?: boolean
          has_coagulation_issue?: boolean
          has_diabetes?: boolean
          has_epilepsy?: boolean
          has_heart_condition?: boolean
          has_hypertension?: boolean
          has_thyroid?: boolean
          is_breastfeeding?: boolean
          is_pregnant?: boolean
          medications?: string | null
          recent_procedures?: string | null
          salon_id?: string
          skin_hair_notes?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_anamnesis_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_anamnesis_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_anamnesis_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      client_anamnesis_changes: {
        Row: {
          changed_by: string | null
          changes: string[]
          client_id: string
          created_at: string
          id: string
          salon_id: string
          source: string
        }
        Insert: {
          changed_by?: string | null
          changes: string[]
          client_id: string
          created_at?: string
          id?: string
          salon_id: string
          source?: string
        }
        Update: {
          changed_by?: string | null
          changes?: string[]
          client_id?: string
          created_at?: string
          id?: string
          salon_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_anamnesis_changes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_anamnesis_changes_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      client_package_items: {
        Row: {
          client_package_id: string
          id: string
          name: string
          salon_id: string
          service_id: string | null
          total: number
          unit_price: number
          used: number
        }
        Insert: {
          client_package_id: string
          id?: string
          name: string
          salon_id: string
          service_id?: string | null
          total?: number
          unit_price?: number
          used?: number
        }
        Update: {
          client_package_id?: string
          id?: string
          name?: string
          salon_id?: string
          service_id?: string | null
          total?: number
          unit_price?: number
          used?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_package_items_client_package_id_fkey"
            columns: ["client_package_id"]
            isOneToOne: false
            referencedRelation: "client_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_package_items_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_package_items_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      club_cycle_items: {
        Row: {
          commission: number
          cycle_id: string
          id: string
          name: string
          salon_id: string
          service_id: string | null
          total: number | null
        }
        Insert: {
          commission?: number
          cycle_id?: string
          id?: string
          name?: string
          salon_id?: string
          service_id?: string | null
          total?: number | null
        }
        Update: {
          commission?: number
          cycle_id?: string
          id?: string
          name?: string
          salon_id?: string
          service_id?: string | null
          total?: number | null
        }
        Relationships: []
      }
      club_cycles: {
        Row: {
          anchor_day: number
          cancel_hours: number
          cash_tx_id: string | null
          created_by: string | null
          id: string
          min_interval_days: number
          paid_at: string
          payment_method: string
          plan_name: string
          price: number
          renews_on: string
          salon_id: string
          starts_on: string
          subscription_id: string
          weekdays: number[]
        }
        Insert: {
          anchor_day?: number
          cancel_hours?: number
          cash_tx_id?: string | null
          created_by?: string | null
          id?: string
          min_interval_days?: number
          paid_at?: string
          payment_method?: string
          plan_name?: string
          price?: number
          renews_on?: string
          salon_id?: string
          starts_on?: string
          subscription_id?: string
          weekdays?: number[]
        }
        Update: {
          anchor_day?: number
          cancel_hours?: number
          cash_tx_id?: string | null
          created_by?: string | null
          id?: string
          min_interval_days?: number
          paid_at?: string
          payment_method?: string
          plan_name?: string
          price?: number
          renews_on?: string
          salon_id?: string
          starts_on?: string
          subscription_id?: string
          weekdays?: number[]
        }
        Relationships: []
      }
      club_plan_items: {
        Row: {
          commission: number
          id: string
          plan_id: string
          salon_id: string
          service_id: string
          total: number | null
        }
        Insert: {
          commission?: number
          id?: string
          plan_id?: string
          salon_id?: string
          service_id?: string
          total?: number | null
        }
        Update: {
          commission?: number
          id?: string
          plan_id?: string
          salon_id?: string
          service_id?: string
          total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "club_plan_items_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "club_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      club_plans: {
        Row: {
          cancel_hours: number
          created_at: string
          id: string
          is_active: boolean
          min_interval_days: number
          name: string
          price: number
          salon_id: string
          weekdays: number[]
        }
        Insert: {
          cancel_hours?: number
          created_at?: string
          id?: string
          is_active?: boolean
          min_interval_days?: number
          name?: string
          price?: number
          salon_id?: string
          weekdays?: number[]
        }
        Update: {
          cancel_hours?: number
          created_at?: string
          id?: string
          is_active?: boolean
          min_interval_days?: number
          name?: string
          price?: number
          salon_id?: string
          weekdays?: number[]
        }
        Relationships: []
      }
      club_subscriptions: {
        Row: {
          cancelled_at: string | null
          client_id: string
          created_at: string
          id: string
          plan_id: string
          salon_id: string
          status: string
        }
        Insert: {
          cancelled_at?: string | null
          client_id?: string
          created_at?: string
          id?: string
          plan_id?: string
          salon_id?: string
          status?: string
        }
        Update: {
          cancelled_at?: string | null
          client_id?: string
          created_at?: string
          id?: string
          plan_id?: string
          salon_id?: string
          status?: string
        }
        Relationships: []
      }
      club_usages: {
        Row: {
          appointment_id: string | null
          appointment_service_id: string | null
          created_at: string
          cycle_item_id: string
          id: string
          reason: string
          reverted_at: string | null
          reverted_by: string | null
          salon_id: string
          used_on: string
        }
        Insert: {
          appointment_id?: string | null
          appointment_service_id?: string | null
          created_at?: string
          cycle_item_id?: string
          id?: string
          reason?: string
          reverted_at?: string | null
          reverted_by?: string | null
          salon_id?: string
          used_on?: string
        }
        Update: {
          appointment_id?: string | null
          appointment_service_id?: string | null
          created_at?: string
          cycle_item_id?: string
          id?: string
          reason?: string
          reverted_at?: string | null
          reverted_by?: string | null
          salon_id?: string
          used_on?: string
        }
        Relationships: []
      }
      client_packages: {
        Row: {
          client_id: string
          created_at: string
          expires_at: string
          id: string
          name: string
          price: number
          purchased_at: string
          salon_id: string
          sold_by: string | null
          status: string
          template_id: string | null
        }
        Insert: {
          client_id: string
          created_at?: string
          expires_at: string
          id?: string
          name: string
          price?: number
          purchased_at?: string
          salon_id: string
          sold_by?: string | null
          status?: string
          template_id?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          name?: string
          price?: number
          purchased_at?: string
          salon_id?: string
          sold_by?: string | null
          status?: string
          template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_packages_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_packages_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_packages_sold_by_fkey"
            columns: ["sold_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_packages_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "package_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      client_service_notes: {
        Row: {
          appointment_id: string | null
          client_id: string
          created_at: string
          created_by: string | null
          had_reaction: boolean
          id: string
          member_id: string | null
          notes: string | null
          performed_on: string
          products: string | null
          reaction: string | null
          salon_id: string
          service_label: string | null
        }
        Insert: {
          appointment_id?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          had_reaction?: boolean
          id?: string
          member_id?: string | null
          notes?: string | null
          performed_on?: string
          products?: string | null
          reaction?: string | null
          salon_id: string
          service_label?: string | null
        }
        Update: {
          appointment_id?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          had_reaction?: boolean
          id?: string
          member_id?: string | null
          notes?: string | null
          performed_on?: string
          products?: string | null
          reaction?: string | null
          salon_id?: string
          service_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_service_notes_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_service_notes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_service_notes_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_service_notes_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          alert_summary: string | null
          birth_date: string | null
          cep: string | null
          city: string | null
          complement: string | null
          created_at: string
          distance_km: number | null
          email: string | null
          full_name: string
          id: string
          last_contacted_at: string | null
          neighborhood: string | null
          notes: string | null
          phone: string | null
          photo_url: string | null
          profile_id: string | null
          referral_source: string | null
          salon_id: string
          state: string | null
          street: string | null
          street_number: string | null
          whatsapp_opt_out: boolean
          whatsapp_opt_out_at: string | null
        }
        Insert: {
          alert_summary?: string | null
          birth_date?: string | null
          cep?: string | null
          city?: string | null
          complement?: string | null
          created_at?: string
          distance_km?: number | null
          email?: string | null
          full_name: string
          id?: string
          last_contacted_at?: string | null
          neighborhood?: string | null
          notes?: string | null
          phone?: string | null
          photo_url?: string | null
          profile_id?: string | null
          referral_source?: string | null
          salon_id: string
          state?: string | null
          street?: string | null
          street_number?: string | null
          whatsapp_opt_out?: boolean
          whatsapp_opt_out_at?: string | null
        }
        Update: {
          alert_summary?: string | null
          birth_date?: string | null
          cep?: string | null
          city?: string | null
          complement?: string | null
          created_at?: string
          distance_km?: number | null
          email?: string | null
          full_name?: string
          id?: string
          last_contacted_at?: string | null
          neighborhood?: string | null
          notes?: string | null
          phone?: string | null
          photo_url?: string | null
          profile_id?: string | null
          referral_source?: string | null
          salon_id?: string
          state?: string | null
          street?: string | null
          street_number?: string | null
          whatsapp_opt_out?: boolean
          whatsapp_opt_out_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clients_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_payments: {
        Row: {
          amount: number
          cash_transaction_id: string | null
          created_at: string
          created_by: string | null
          id: string
          member_id: string
          notes: string | null
          period_end: string
          period_start: string
          salon_id: string
        }
        Insert: {
          amount: number
          cash_transaction_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          member_id: string
          notes?: string | null
          period_end: string
          period_start: string
          salon_id: string
        }
        Update: {
          amount?: number
          cash_transaction_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          member_id?: string
          notes?: string | null
          period_end?: string
          period_start?: string
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_payments_cash_transaction_id_fkey"
            columns: ["cash_transaction_id"]
            isOneToOne: false
            referencedRelation: "cash_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      commissions: {
        Row: {
          amount: number
          appointment_id: string | null
          appointment_service_id: string | null
          base_amount: number
          created_at: string
          id: string
          is_paid: boolean
          member_id: string
          paid_at: string | null
          percent: number
          salon_id: string
        }
        Insert: {
          amount?: number
          appointment_id?: string | null
          appointment_service_id?: string | null
          base_amount?: number
          created_at?: string
          id?: string
          is_paid?: boolean
          member_id: string
          paid_at?: string | null
          percent?: number
          salon_id: string
        }
        Update: {
          amount?: number
          appointment_id?: string | null
          appointment_service_id?: string | null
          base_amount?: number
          created_at?: string
          id?: string
          is_paid?: boolean
          member_id?: string
          paid_at?: string | null
          percent?: number
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commissions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_appointment_service_id_fkey"
            columns: ["appointment_service_id"]
            isOneToOne: false
            referencedRelation: "appointment_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      fixed_costs: {
        Row: {
          amount: number
          created_at: string
          due_day: number | null
          id: string
          is_active: boolean
          name: string
          salon_id: string
          type: string
        }
        Insert: {
          amount?: number
          created_at?: string
          due_day?: number | null
          id?: string
          is_active?: boolean
          name: string
          salon_id: string
          type: string
        }
        Update: {
          amount?: number
          created_at?: string
          due_day?: number | null
          id?: string
          is_active?: boolean
          name?: string
          salon_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "fixed_costs_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      gestor_dismissals: {
        Row: {
          dismissed_on: string
          salon_id: string
          signal_key: string
          updated_at: string
        }
        Insert: {
          dismissed_on: string
          salon_id: string
          signal_key: string
          updated_at?: string
        }
        Update: {
          dismissed_on?: string
          salon_id?: string
          signal_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gestor_dismissals_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      growth_leads: {
        Row: {
          accepts_marketing: boolean
          channel: string
          consent_at: string | null
          consent_text: string | null
          contact: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          neighborhood: string | null
          notes: string | null
          owner_name: string | null
          stage: string
          updated_at: string
        }
        Insert: {
          accepts_marketing?: boolean
          channel?: string
          consent_at?: string | null
          consent_text?: string | null
          contact?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          neighborhood?: string | null
          notes?: string | null
          owner_name?: string | null
          stage?: string
          updated_at?: string
        }
        Update: {
          accepts_marketing?: boolean
          channel?: string
          consent_at?: string | null
          consent_text?: string | null
          contact?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          neighborhood?: string | null
          notes?: string | null
          owner_name?: string | null
          stage?: string
          updated_at?: string
        }
        Relationships: []
      }
      member_permissions: {
        Row: {
          allowed: boolean
          member_id: string
          permission_key: string
        }
        Insert: {
          allowed: boolean
          member_id: string
          permission_key: string
        }
        Update: {
          allowed?: boolean
          member_id?: string
          permission_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_permissions_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
        ]
      }
      mrr_snapshots: {
        Row: {
          active: number
          canceled: number
          mrr: number
          past_due: number
          snapshot_date: string
          total: number
          trialing: number
        }
        Insert: {
          active?: number
          canceled?: number
          mrr?: number
          past_due?: number
          snapshot_date: string
          total?: number
          trialing?: number
        }
        Update: {
          active?: number
          canceled?: number
          mrr?: number
          past_due?: number
          snapshot_date?: string
          total?: number
          trialing?: number
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          data: Json
          id: string
          read_at: string | null
          recipient_id: string
          salon_id: string | null
          title: string
          type: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          data?: Json
          id?: string
          read_at?: string | null
          recipient_id: string
          salon_id?: string | null
          title: string
          type: string
        }
        Update: {
          body?: string | null
          created_at?: string
          data?: Json
          id?: string
          read_at?: string | null
          recipient_id?: string
          salon_id?: string | null
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      package_redemptions: {
        Row: {
          appointment_id: string | null
          client_package_id: string
          commission_amount: number
          created_by: string | null
          id: string
          item_id: string
          member_id: string | null
          salon_id: string
          used_at: string
        }
        Insert: {
          appointment_id?: string | null
          client_package_id: string
          commission_amount?: number
          created_by?: string | null
          id?: string
          item_id: string
          member_id?: string | null
          salon_id: string
          used_at?: string
        }
        Update: {
          appointment_id?: string | null
          client_package_id?: string
          commission_amount?: number
          created_by?: string | null
          id?: string
          item_id?: string
          member_id?: string | null
          salon_id?: string
          used_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "package_redemptions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_redemptions_client_package_id_fkey"
            columns: ["client_package_id"]
            isOneToOne: false
            referencedRelation: "client_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_redemptions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_redemptions_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "client_package_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_redemptions_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_redemptions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      package_template_items: {
        Row: {
          id: string
          quantity: number
          salon_id: string
          service_id: string
          template_id: string
        }
        Insert: {
          id?: string
          quantity?: number
          salon_id: string
          service_id: string
          template_id: string
        }
        Update: {
          id?: string
          quantity?: number
          salon_id?: string
          service_id?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "package_template_items_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_template_items_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_template_items_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "package_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      package_templates: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          price: number
          salon_id: string
          validity_days: number
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          price?: number
          salon_id: string
          validity_days?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          price?: number
          salon_id?: string
          validity_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "package_templates_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          category: string
          key: string
          label: string
        }
        Insert: {
          category: string
          key: string
          label: string
        }
        Update: {
          category?: string
          key?: string
          label?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          profile_id: string
        }
        Insert: {
          created_at?: string
          profile_id: string
        }
        Update: {
          created_at?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_admins_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_announcements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          kind: string
          link_label: string | null
          link_url: string | null
          message: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          link_label?: string | null
          link_url?: string | null
          message: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          link_label?: string | null
          link_url?: string | null
          message?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          cost_price: number
          created_at: string
          id: string
          is_active: boolean
          is_resale: boolean
          min_quantity: number
          name: string
          package_size: number
          quantity: number
          sale_price: number
          salon_id: string
          sku: string | null
          unit: string
        }
        Insert: {
          cost_price?: number
          created_at?: string
          id?: string
          is_active?: boolean
          is_resale?: boolean
          min_quantity?: number
          name: string
          package_size?: number
          quantity?: number
          sale_price?: number
          salon_id: string
          sku?: string | null
          unit?: string
        }
        Update: {
          cost_price?: number
          created_at?: string
          id?: string
          is_active?: boolean
          is_resale?: boolean
          min_quantity?: number
          name?: string
          package_size?: number
          quantity?: number
          sale_price?: number
          salon_id?: string
          sku?: string | null
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      product_suggestions: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          id: string
          reply: string | null
          salon_id: string
          status: string
          update_id: string | null
          updated_at: string
        }
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          id?: string
          reply?: string | null
          salon_id: string
          status?: string
          update_id?: string | null
          updated_at?: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          id?: string
          reply?: string | null
          salon_id?: string
          status?: string
          update_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_suggestions_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_suggestions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_suggestions_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: false
            referencedRelation: "product_updates"
            referencedColumns: ["id"]
          },
        ]
      }
      product_updates: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          shipped_at: string | null
          status: string
          title: string
        }
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          shipped_at?: string | null
          status?: string
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          shipped_at?: string | null
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_updates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_services: {
        Row: {
          commission_percent: number | null
          custom_duration_min: number | null
          custom_price: number | null
          id: string
          member_id: string
          salon_id: string
          service_id: string
        }
        Insert: {
          commission_percent?: number | null
          custom_duration_min?: number | null
          custom_price?: number | null
          id?: string
          member_id: string
          salon_id: string
          service_id: string
        }
        Update: {
          commission_percent?: number | null
          custom_duration_min?: number | null
          custom_price?: number | null
          id?: string
          member_id?: string
          salon_id?: string
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_services_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_services_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          phone: string | null
          updated_at: string
          updates_seen_at: string | null
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          phone?: string | null
          updated_at?: string
          updates_seen_at?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          phone?: string | null
          updated_at?: string
          updates_seen_at?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          created_at: string
          id: string
          profile_id: string
          salon_id: string
          token: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          profile_id: string
          salon_id: string
          token: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          profile_id?: string
          salon_id?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_subscriptions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      queue_days: {
        Row: {
          accepting: boolean
          closed_at: string | null
          day: string
          id: string
          last_number: number
          opened_at: string
          opened_by: string | null
          salon_id: string
        }
        Insert: {
          accepting?: boolean
          closed_at?: string | null
          day?: string
          id?: string
          last_number?: number
          opened_at?: string
          opened_by?: string | null
          salon_id?: string
        }
        Update: {
          accepting?: boolean
          closed_at?: string | null
          day?: string
          id?: string
          last_number?: number
          opened_at?: string
          opened_by?: string | null
          salon_id?: string
        }
        Relationships: []
      }
      queue_ticket_services: {
        Row: {
          id: string
          minutes: number
          name: string
          position: number
          salon_id: string
          service_id: string | null
          ticket_id: string
        }
        Insert: {
          id?: string
          minutes?: number
          name?: string
          position?: number
          salon_id?: string
          service_id?: string | null
          ticket_id?: string
        }
        Update: {
          id?: string
          minutes?: number
          name?: string
          position?: number
          salon_id?: string
          service_id?: string | null
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "queue_ticket_services_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "queue_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      queue_tickets: {
        Row: {
          appointment_id: string | null
          called_at: string | null
          called_member_id: string | null
          calls: number
          created_at: string
          day_id: string
          device_token_hash: string | null
          ended_at: string | null
          id: string
          last_called_at: string | null
          member_id: string | null
          minutes: number
          name: string
          notified_at: string | null
          number: number
          on_my_way_at: string | null
          phone: string | null
          salon_id: string
          skips: number
          sort: number
          source: string
          started_at: string | null
          state: string
        }
        Insert: {
          appointment_id?: string | null
          called_at?: string | null
          called_member_id?: string | null
          calls?: number
          created_at?: string
          day_id?: string
          device_token_hash?: string | null
          ended_at?: string | null
          id?: string
          last_called_at?: string | null
          member_id?: string | null
          minutes?: number
          name?: string
          notified_at?: string | null
          number?: number
          on_my_way_at?: string | null
          phone?: string | null
          salon_id?: string
          skips?: number
          sort?: number
          source?: string
          started_at?: string | null
          state?: string
        }
        Update: {
          appointment_id?: string | null
          called_at?: string | null
          called_member_id?: string | null
          calls?: number
          created_at?: string
          day_id?: string
          device_token_hash?: string | null
          ended_at?: string | null
          id?: string
          last_called_at?: string | null
          member_id?: string | null
          minutes?: number
          name?: string
          notified_at?: string | null
          number?: number
          on_my_way_at?: string | null
          phone?: string | null
          salon_id?: string
          skips?: number
          sort?: number
          source?: string
          started_at?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "queue_tickets_day_id_fkey"
            columns: ["day_id"]
            isOneToOne: false
            referencedRelation: "queue_days"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          allowed: boolean
          permission_key: string
          role: Database["public"]["Enums"]["member_role"]
        }
        Insert: {
          allowed?: boolean
          permission_key: string
          role: Database["public"]["Enums"]["member_role"]
        }
        Update: {
          allowed?: boolean
          permission_key?: string
          role?: Database["public"]["Enums"]["member_role"]
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
        ]
      }
      salon_gallery: {
        Row: {
          caption: string | null
          created_at: string
          id: string
          salon_id: string
          sort_order: number
          url: string
        }
        Insert: {
          caption?: string | null
          created_at?: string
          id?: string
          salon_id: string
          sort_order?: number
          url: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          id?: string
          salon_id?: string
          sort_order?: number
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_gallery_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_invites: {
        Row: {
          accepted_at: string | null
          commission_percent: number
          created_at: string
          display_name: string | null
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          role: Database["public"]["Enums"]["member_role"]
          salon_id: string
          status: string
          token: string
        }
        Insert: {
          accepted_at?: string | null
          commission_percent?: number
          created_at?: string
          display_name?: string | null
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          salon_id: string
          status?: string
          token?: string
        }
        Update: {
          accepted_at?: string | null
          commission_percent?: number
          created_at?: string
          display_name?: string | null
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          salon_id?: string
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_invites_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_member_details: {
        Row: {
          birth_date: string | null
          chair_rent_amount: number | null
          chair_rent_due_day: number | null
          city: string | null
          complement: string | null
          contract_signed: boolean
          contract_signed_at: string | null
          cpf: string | null
          employment_type: string | null
          member_id: string
          neighborhood: string | null
          notes: string | null
          number: string | null
          personal_phone: string | null
          rg: string | null
          salon_id: string
          state: string | null
          street: string | null
          updated_at: string
          updated_by: string | null
          zip: string | null
        }
        Insert: {
          birth_date?: string | null
          chair_rent_amount?: number | null
          chair_rent_due_day?: number | null
          city?: string | null
          complement?: string | null
          contract_signed?: boolean
          contract_signed_at?: string | null
          cpf?: string | null
          employment_type?: string | null
          member_id: string
          neighborhood?: string | null
          notes?: string | null
          number?: string | null
          personal_phone?: string | null
          rg?: string | null
          salon_id: string
          state?: string | null
          street?: string | null
          updated_at?: string
          updated_by?: string | null
          zip?: string | null
        }
        Update: {
          birth_date?: string | null
          chair_rent_amount?: number | null
          chair_rent_due_day?: number | null
          city?: string | null
          complement?: string | null
          contract_signed?: boolean
          contract_signed_at?: string | null
          cpf?: string | null
          employment_type?: string | null
          member_id?: string
          neighborhood?: string | null
          notes?: string | null
          number?: string | null
          personal_phone?: string | null
          rg?: string | null
          salon_id?: string
          state?: string | null
          street?: string | null
          updated_at?: string
          updated_by?: string | null
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "salon_member_details_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_member_details_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_member_details_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_members: {
        Row: {
          bio: string | null
          color: string | null
          commission_percent: number
          created_at: string
          display_name: string | null
          id: string
          is_active: boolean
          photo_url: string | null
          profile_id: string
          role: Database["public"]["Enums"]["member_role"]
          salon_id: string
        }
        Insert: {
          bio?: string | null
          color?: string | null
          commission_percent?: number
          created_at?: string
          display_name?: string | null
          id?: string
          is_active?: boolean
          photo_url?: string | null
          profile_id: string
          role?: Database["public"]["Enums"]["member_role"]
          salon_id: string
        }
        Update: {
          bio?: string | null
          color?: string | null
          commission_percent?: number
          created_at?: string
          display_name?: string | null
          id?: string
          is_active?: boolean
          photo_url?: string | null
          profile_id?: string
          role?: Database["public"]["Enums"]["member_role"]
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_members_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_role_permissions: {
        Row: {
          allowed: boolean
          id: string
          permission_key: string
          role: Database["public"]["Enums"]["member_role"]
          salon_id: string
        }
        Insert: {
          allowed?: boolean
          id?: string
          permission_key: string
          role: Database["public"]["Enums"]["member_role"]
          salon_id: string
        }
        Update: {
          allowed?: boolean
          id?: string
          permission_key?: string
          role?: Database["public"]["Enums"]["member_role"]
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_role_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "salon_role_permissions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_subscriptions: {
        Row: {
          asaas_customer_id: string | null
          asaas_subscription_id: string | null
          current_period_end: string | null
          pending_plan: string | null
          plan: string
          salon_id: string
          status: string
          trial_ends_at: string
          updated_at: string
          value: number | null
        }
        Insert: {
          asaas_customer_id?: string | null
          asaas_subscription_id?: string | null
          current_period_end?: string | null
          pending_plan?: string | null
          plan?: string
          salon_id: string
          status?: string
          trial_ends_at?: string
          updated_at?: string
          value?: number | null
        }
        Update: {
          asaas_customer_id?: string | null
          asaas_subscription_id?: string | null
          current_period_end?: string | null
          pending_plan?: string | null
          plan?: string
          salon_id?: string
          status?: string
          trial_ends_at?: string
          updated_at?: string
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "salon_subscriptions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: true
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salons: {
        Row: {
          queue_available: boolean
          queue_code: string
          queue_enabled: boolean
          queue_max: number
          queue_notify_ahead: number
          queue_tolerance_min: number
          queue_via_link: boolean
          club_enabled: boolean
          address: string | null
          address_visibility: string
          agenda_color_mode: string
          allow_simultaneous: boolean
          achievements_enabled: boolean
          achievements_off: string[]
          achievement_reward_days: number
          achievement_rewards: Json
          cash_discount_enabled: boolean
          cash_max_discount_percent: number
          deposit_cancel_hours: number
          deposit_enabled: boolean
          deposit_percent: number
          cep: string | null
          city: string | null
          color_theme: string
          complement: string | null
          created_at: string
          email: string | null
          facebook: string | null
          google_business: string | null
          home_extra_km_fee: number
          home_first_km_fee: number
          home_max_km: number | null
          home_service_enabled: boolean
          home_terms: string | null
          id: string
          instagram: string | null
          is_active: boolean
          is_demo: boolean
          lat: number | null
          listed_in_directory: boolean
          lng: number | null
          logo_url: string | null
          name: string
          neighborhood: string | null
          niche: Database["public"]["Enums"]["salon_niche"]
          onboarding_done_at: string | null
          owner_id: string
          phone: string | null
          slug: string
          state: string | null
          street: string | null
          street_number: string | null
          theme: Json
          timezone: string
          updated_at: string
        }
        Insert: {
          queue_available?: boolean
          queue_code?: string
          queue_enabled?: boolean
          queue_max?: number
          queue_notify_ahead?: number
          queue_tolerance_min?: number
          queue_via_link?: boolean
          club_enabled?: boolean
          address?: string | null
          address_visibility?: string
          agenda_color_mode?: string
          allow_simultaneous?: boolean
          achievements_enabled?: boolean
          achievements_off?: string[]
          achievement_reward_days?: number
          achievement_rewards?: Json
          cash_discount_enabled?: boolean
          cash_max_discount_percent?: number
          deposit_cancel_hours?: number
          deposit_enabled?: boolean
          deposit_percent?: number
          cep?: string | null
          city?: string | null
          color_theme?: string
          complement?: string | null
          created_at?: string
          email?: string | null
          facebook?: string | null
          google_business?: string | null
          home_extra_km_fee?: number
          home_first_km_fee?: number
          home_max_km?: number | null
          home_service_enabled?: boolean
          home_terms?: string | null
          id?: string
          instagram?: string | null
          is_active?: boolean
          is_demo?: boolean
          lat?: number | null
          listed_in_directory?: boolean
          lng?: number | null
          logo_url?: string | null
          name: string
          neighborhood?: string | null
          niche?: Database["public"]["Enums"]["salon_niche"]
          onboarding_done_at?: string | null
          owner_id: string
          phone?: string | null
          slug: string
          state?: string | null
          street?: string | null
          street_number?: string | null
          theme?: Json
          timezone?: string
          updated_at?: string
        }
        Update: {
          queue_available?: boolean
          queue_code?: string
          queue_enabled?: boolean
          queue_max?: number
          queue_notify_ahead?: number
          queue_tolerance_min?: number
          queue_via_link?: boolean
          club_enabled?: boolean
          address?: string | null
          address_visibility?: string
          agenda_color_mode?: string
          allow_simultaneous?: boolean
          achievements_enabled?: boolean
          achievements_off?: string[]
          achievement_reward_days?: number
          achievement_rewards?: Json
          cash_discount_enabled?: boolean
          cash_max_discount_percent?: number
          deposit_cancel_hours?: number
          deposit_enabled?: boolean
          deposit_percent?: number
          cep?: string | null
          city?: string | null
          color_theme?: string
          complement?: string | null
          created_at?: string
          email?: string | null
          facebook?: string | null
          google_business?: string | null
          home_extra_km_fee?: number
          home_first_km_fee?: number
          home_max_km?: number | null
          home_service_enabled?: boolean
          home_terms?: string | null
          id?: string
          instagram?: string | null
          is_active?: boolean
          is_demo?: boolean
          lat?: number | null
          listed_in_directory?: boolean
          lng?: number | null
          logo_url?: string | null
          name?: string
          neighborhood?: string | null
          niche?: Database["public"]["Enums"]["salon_niche"]
          onboarding_done_at?: string | null
          owner_id?: string
          phone?: string | null
          slug?: string
          state?: string | null
          street?: string | null
          street_number?: string | null
          theme?: Json
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "salons_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_blocks: {
        Row: {
          appointment_id: string | null
          created_at: string
          ends_at: string
          id: string
          member_id: string | null
          reason: string | null
          salon_id: string
          starts_at: string
        }
        Insert: {
          appointment_id?: string | null
          created_at?: string
          ends_at: string
          id?: string
          member_id?: string | null
          reason?: string | null
          salon_id: string
          starts_at: string
        }
        Update: {
          appointment_id?: string | null
          created_at?: string
          ends_at?: string
          id?: string
          member_id?: string | null
          reason?: string | null
          salon_id?: string
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_blocks_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_blocks_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_blocks_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      service_categories: {
        Row: {
          created_at: string
          id: string
          name: string
          salon_id: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          salon_id: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          salon_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "service_categories_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      service_products: {
        Row: {
          id: string
          product_id: string
          quantity: number
          salon_id: string
          service_id: string
        }
        Insert: {
          id?: string
          product_id: string
          quantity?: number
          salon_id: string
          service_id: string
        }
        Update: {
          id?: string
          product_id?: string
          quantity?: number
          salon_id?: string
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_products_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_products_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          allows_home_service: boolean
          bring_own_tools: boolean
          category_id: string | null
          color: string | null
          commission_percent: number | null
          created_at: string
          description: string | null
          duration_min: number
          finish_time_min: number
          id: string
          is_active: boolean
          name: string
          price: number
          price_type: string
          processing_time_min: number
          return_days: number | null
          salon_id: string
        }
        Insert: {
          allows_home_service?: boolean
          bring_own_tools?: boolean
          category_id?: string | null
          color?: string | null
          commission_percent?: number | null
          created_at?: string
          description?: string | null
          duration_min?: number
          finish_time_min?: number
          id?: string
          is_active?: boolean
          name: string
          price?: number
          price_type?: string
          processing_time_min?: number
          return_days?: number | null
          salon_id: string
        }
        Update: {
          allows_home_service?: boolean
          bring_own_tools?: boolean
          category_id?: string | null
          color?: string | null
          commission_percent?: number | null
          created_at?: string
          description?: string | null
          duration_min?: number
          finish_time_min?: number
          id?: string
          is_active?: boolean
          name?: string
          price?: number
          price_type?: string
          processing_time_min?: number
          return_days?: number | null
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "service_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          appointment_id: string | null
          created_at: string
          created_by: string | null
          id: string
          product_id: string
          quantity: number
          reason: string | null
          salon_id: string
          type: Database["public"]["Enums"]["stock_movement_type"]
        }
        Insert: {
          appointment_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          product_id: string
          quantity: number
          reason?: string | null
          salon_id: string
          type: Database["public"]["Enums"]["stock_movement_type"]
        }
        Update: {
          appointment_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          product_id?: string
          quantity?: number
          reason?: string | null
          salon_id?: string
          type?: Database["public"]["Enums"]["stock_movement_type"]
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      webauthn_credentials: {
        Row: {
          counter: number
          created_at: string
          credential_id: string
          device_name: string | null
          id: string
          last_used_at: string | null
          public_key: string
          transports: string[] | null
          user_id: string
        }
        Insert: {
          counter?: number
          created_at?: string
          credential_id: string
          device_name?: string | null
          id?: string
          last_used_at?: string | null
          public_key: string
          transports?: string[] | null
          user_id: string
        }
        Update: {
          counter?: number
          created_at?: string
          credential_id?: string
          device_name?: string | null
          id?: string
          last_used_at?: string | null
          public_key?: string
          transports?: string[] | null
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_inbox: {
        Row: {
          acted: boolean
          appointment_id: string | null
          body: string
          client_id: string | null
          created_at: string
          id: string
          intent: string
          phone: string
          provider_message_id: string | null
          salon_id: string
        }
        Insert: {
          acted?: boolean
          appointment_id?: string | null
          body: string
          client_id?: string | null
          created_at?: string
          id?: string
          intent: string
          phone: string
          provider_message_id?: string | null
          salon_id: string
        }
        Update: {
          acted?: boolean
          appointment_id?: string | null
          body?: string
          client_id?: string | null
          created_at?: string
          id?: string
          intent?: string
          phone?: string
          provider_message_id?: string | null
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_inbox_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_inbox_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_inbox_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_instances: {
        Row: {
          connected_at: string | null
          created_at: string
          daily_cap: number
          failure_count: number
          id: string
          instance_name: string
          last_error: string | null
          next_send_at: string | null
          paused_at: string | null
          paused_reason: string | null
          phone_number: string | null
          ramp_started_at: string | null
          salon_id: string
          send_booking_receipt: boolean
          send_reminder_confirm: boolean
          send_review_request: boolean
          send_thank_you: boolean
          send_winback_auto: boolean
          winback_days: number
          winback_campaign_id: string | null
          send_birthday: boolean
          birthday_campaign_id: string | null
          send_waitlist_open: boolean
          send_service_return: boolean
          send_package_reminder: boolean
          status: Database["public"]["Enums"]["whatsapp_instance_status"]
          updated_at: string
          webhook_set_at: string | null
        }
        Insert: {
          connected_at?: string | null
          created_at?: string
          daily_cap?: number
          failure_count?: number
          id?: string
          instance_name: string
          last_error?: string | null
          next_send_at?: string | null
          paused_at?: string | null
          paused_reason?: string | null
          phone_number?: string | null
          ramp_started_at?: string | null
          salon_id: string
          send_booking_receipt?: boolean
          send_reminder_confirm?: boolean
          send_review_request?: boolean
          send_thank_you?: boolean
          send_winback_auto?: boolean
          winback_days?: number
          winback_campaign_id?: string | null
          send_birthday?: boolean
          birthday_campaign_id?: string | null
          send_waitlist_open?: boolean
          send_service_return?: boolean
          send_package_reminder?: boolean
          status?: Database["public"]["Enums"]["whatsapp_instance_status"]
          updated_at?: string
          webhook_set_at?: string | null
        }
        Update: {
          connected_at?: string | null
          created_at?: string
          daily_cap?: number
          failure_count?: number
          id?: string
          instance_name?: string
          last_error?: string | null
          next_send_at?: string | null
          paused_at?: string | null
          paused_reason?: string | null
          phone_number?: string | null
          ramp_started_at?: string | null
          salon_id?: string
          send_booking_receipt?: boolean
          send_reminder_confirm?: boolean
          send_review_request?: boolean
          send_thank_you?: boolean
          send_winback_auto?: boolean
          winback_days?: number
          winback_campaign_id?: string | null
          send_birthday?: boolean
          birthday_campaign_id?: string | null
          send_waitlist_open?: boolean
          send_service_return?: boolean
          send_package_reminder?: boolean
          status?: Database["public"]["Enums"]["whatsapp_instance_status"]
          updated_at?: string
          webhook_set_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_instances_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: true
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_outbox: {
        Row: {
          appointment_id: string | null
          attempts: number
          body: string
          client_id: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["whatsapp_message_kind"]
          last_error: string | null
          phone: string
          provider_message_id: string | null
          salon_id: string
          scheduled_for: string
          sent_at: string | null
          skip_reason: string | null
          status: Database["public"]["Enums"]["whatsapp_outbox_status"]
          updated_at: string
        }
        Insert: {
          appointment_id?: string | null
          attempts?: number
          body: string
          client_id?: string | null
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["whatsapp_message_kind"]
          last_error?: string | null
          phone: string
          provider_message_id?: string | null
          salon_id: string
          scheduled_for?: string
          sent_at?: string | null
          skip_reason?: string | null
          status?: Database["public"]["Enums"]["whatsapp_outbox_status"]
          updated_at?: string
        }
        Update: {
          appointment_id?: string | null
          attempts?: number
          body?: string
          client_id?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["whatsapp_message_kind"]
          last_error?: string | null
          phone?: string
          provider_message_id?: string | null
          salon_id?: string
          scheduled_for?: string
          sent_at?: string | null
          skip_reason?: string | null
          status?: Database["public"]["Enums"]["whatsapp_outbox_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_outbox_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_outbox_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_outbox_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_templates: {
        Row: {
          body: string
          created_at: string
          id: string
          is_active: boolean
          kind: Database["public"]["Enums"]["whatsapp_message_kind"]
          salon_id: string | null
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          is_active?: boolean
          kind: Database["public"]["Enums"]["whatsapp_message_kind"]
          salon_id?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["whatsapp_message_kind"]
          salon_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_templates_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      working_hours: {
        Row: {
          created_at: string
          end_time: string
          id: string
          member_id: string | null
          salon_id: string
          start_time: string
          weekday: number
        }
        Insert: {
          created_at?: string
          end_time: string
          id?: string
          member_id?: string | null
          salon_id: string
          start_time: string
          weekday: number
        }
        Update: {
          created_at?: string
          end_time?: string
          id?: string
          member_id?: string | null
          salon_id?: string
          start_time?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "working_hours_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "salon_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "working_hours_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _appt_check_conflicts: {
        Args: { p_member: string; p_service_ids: string[]; p_starts_at: string }
        Returns: undefined
      }
      _appt_fill: {
        Args: {
          p_appt: string
          p_member: string
          p_member_commission: number
          p_salon: string
          p_service_ids: string[]
          p_starts_at: string
        }
        Returns: string
      }
      _appt_total_span: {
        Args: { p_salon: string; p_service_ids: string[] }
        Returns: number
      }
      accept_invite: {
        Args: {
          p_bio?: string
          p_display_name?: string
          p_full_name?: string
          p_phone?: string
          p_token: string
        }
        Returns: string
      }
      add_appointment_service: {
        Args: { p_appointment: string; p_service_id: string }
        Returns: Json
      }
      add_member_by_email: {
        Args: {
          p_display_name?: string
          p_email: string
          p_role?: Database["public"]["Enums"]["member_role"]
          p_salon: string
        }
        Returns: {
          bio: string | null
          color: string | null
          commission_percent: number
          created_at: string
          display_name: string | null
          id: string
          is_active: boolean
          photo_url: string | null
          profile_id: string
          role: Database["public"]["Enums"]["member_role"]
          salon_id: string
        }
        SetofOptions: {
          from: "*"
          to: "salon_members"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_add_admin: { Args: { p_email: string }; Returns: undefined }
      admin_audit: {
        Args: { p_limit?: number }
        Returns: {
          action: string
          actor_email: string
          created_at: string
          detail: Json
          id: string
          salon_name: string
        }[]
      }
      admin_create_announcement: {
        Args: {
          p_kind: string
          p_link_label: string
          p_link_url: string
          p_message: string
        }
        Returns: undefined
      }
      admin_create_blog_post: {
        Args: {
          p_body: string
          p_category: string
          p_excerpt: string
          p_is_published: boolean
          p_published_at: string
          p_read_minutes: number
          p_slug: string
          p_title: string
        }
        Returns: string
      }
      admin_delete_announcement: { Args: { p_id: string }; Returns: undefined }
      admin_delete_blog_post: { Args: { p_id: string }; Returns: undefined }
      admin_extend_trial: {
        Args: { p_days: number; p_salon: string }
        Returns: undefined
      }
      admin_list_admins: {
        Args: never
        Returns: {
          created_at: string
          email: string
          full_name: string
          profile_id: string
        }[]
      }
      admin_list_announcements: {
        Args: never
        Returns: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          kind: string
          link_label: string | null
          link_url: string | null
          message: string
        }[]
        SetofOptions: {
          from: "*"
          to: "platform_announcements"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_list_blog_posts: {
        Args: never
        Returns: {
          body: string
          category: string
          created_at: string
          created_by: string | null
          excerpt: string
          id: string
          is_published: boolean
          published_at: string
          read_minutes: number
          slug: string
          title: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "blog_posts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_list_salons: {
        Args: never
        Returns: {
          appts_30d: number
          clients_count: number
          created_at: string
          current_period_end: string
          is_active: boolean
          last_activity: string
          members_count: number
          name: string
          owner_email: string
          owner_name: string
          plan: string
          salon_id: string
          slug: string
          status: string
          trial_ends_at: string
          value: number
        }[]
      }
      admin_metrics: { Args: never; Returns: Json }
      admin_mrr_history: {
        Args: never
        Returns: {
          month: string
          mrr: number
        }[]
      }
      admin_overview: {
        Args: never
        Returns: {
          active: number
          canceled: number
          mrr: number
          new_30d: number
          past_due: number
          total_salons: number
          trialing: number
        }[]
      }
      admin_remove_admin: { Args: { p_profile: string }; Returns: undefined }
      admin_set_announcement_active: {
        Args: { p_active: boolean; p_id: string }
        Returns: undefined
      }
      admin_set_plan: {
        Args: { p_plan: string; p_salon: string }
        Returns: undefined
      }
      admin_set_status: {
        Args: { p_salon: string; p_status: string }
        Returns: undefined
      }
      admin_update_blog_post: {
        Args: {
          p_body: string
          p_category: string
          p_excerpt: string
          p_id: string
          p_is_published: boolean
          p_published_at: string
          p_read_minutes: number
          p_slug: string
          p_title: string
        }
        Returns: undefined
      }
      agenda_revenue_by_hour: {
        Args: { p_salon: string; p_weekday: number; p_window_days?: number }
        Returns: {
          avg_ticket: number
          hour_bucket: number
          sample_count: number
        }[]
      }
      appointment_notice: {
        Args: {
          p_appointment: string
          p_event: string
          p_health?: boolean
          p_recipient?: string
        }
        Returns: Json
      }
      book_appointment: {
        Args: {
          p_address?: Json
          p_client_name: string
          p_client_phone: string
          p_member: string
          p_notes?: string
          p_salon: string
          p_service_ids: string[]
          p_service_mode?: string
          p_starts_at: string
        }
        Returns: {
          client_id: string | null
          created_at: string
          created_by: string | null
          ends_at: string
          home_address: string | null
          id: string
          inspiration_gallery_ids: string[]
          member_id: string
          notes: string | null
          payment_method: string | null
          reminder_sent_at: string | null
          salon_id: string
          service_mode: string
          source: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          total_price: number
          travel_fee: number
          travel_km: number | null
          travel_minutes: number | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "appointments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      brl: { Args: { p: number }; Returns: string }
      campaign_discount: {
        Args: { p_on: string; p_salon: string; p_service: string }
        Returns: number
      }
      campaign_for_service: {
        Args: { p_on: string; p_salon: string; p_service: string }
        Returns: {
          campaign_id: string
          discount_percent: number
        }[]
      }
      campaign_performance: {
        Args: { p_salon: string }
        Returns: {
          bookings: number
          campaign_id: string
          campaign_name: string
          discount_given: number
          revenue: number
        }[]
      }
      capture_demo_lead: {
        Args: {
          p_accepts_marketing: boolean
          p_consent_text: string
          p_contact: string
          p_email: string
          p_name: string
        }
        Returns: undefined
      }
      capture_mrr_snapshot: { Args: never; Returns: undefined }
      cash_sell_product: {
        Args: {
          p_payment_method: string
          p_product: string
          p_qty: number
          p_session: string
        }
        Returns: undefined
      }
      client_has_overlap: {
        Args: { p_client: string; p_end: string; p_start: string }
        Returns: boolean
      }
      commission_totals: {
        Args: { p_salon: string; p_from: string; p_to: string; p_member?: string }
        Returns: {
          member_id: string
          name: string
          earned: number
        }[]
      }
      clients_overview: {
        Args: { p_salon: string }
        Returns: {
          client_id: string
          last_visit: string
          total_spent: number
          visits: number
        }[]
      }
      create_invite: {
        Args: {
          p_commission?: number
          p_display_name?: string
          p_email: string
          p_role?: Database["public"]["Enums"]["member_role"]
          p_salon: string
        }
        Returns: {
          accepted_at: string | null
          commission_percent: number
          created_at: string
          display_name: string | null
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          role: Database["public"]["Enums"]["member_role"]
          salon_id: string
          status: string
          token: string
        }
        SetofOptions: {
          from: "*"
          to: "salon_invites"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_salon: {
        Args: {
          p_name: string
          p_niche?: Database["public"]["Enums"]["salon_niche"]
          p_slug: string
          p_theme?: Json
        }
        Returns: {
          address: string | null
          address_visibility: string
          agenda_color_mode: string
          allow_simultaneous: boolean
          cash_discount_enabled: boolean
          cash_max_discount_percent: number
          deposit_cancel_hours: number
          deposit_enabled: boolean
          deposit_percent: number
          cep: string | null
          city: string | null
          color_theme: string
          complement: string | null
          created_at: string
          email: string | null
          facebook: string | null
          google_business: string | null
          home_extra_km_fee: number
          home_first_km_fee: number
          home_max_km: number | null
          home_service_enabled: boolean
          home_terms: string | null
          id: string
          instagram: string | null
          is_active: boolean
          is_demo: boolean
          lat: number | null
          listed_in_directory: boolean
          lng: number | null
          logo_url: string | null
          name: string
          neighborhood: string | null
          niche: Database["public"]["Enums"]["salon_niche"]
          onboarding_done_at: string | null
          owner_id: string
          phone: string | null
          slug: string
          state: string | null
          street: string | null
          street_number: string | null
          theme: Json
          timezone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "salons"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_staff_appointment: {
        Args: {
          p_address?: Json
          p_client: string
          p_force?: boolean
          p_member: string
          p_salon: string
          p_service_ids: string[]
          p_service_mode?: string
          p_starts_at: string
          p_status?: Database["public"]["Enums"]["appointment_status"]
        }
        Returns: {
          client_id: string | null
          created_at: string
          created_by: string | null
          ends_at: string
          home_address: string | null
          id: string
          inspiration_gallery_ids: string[]
          member_id: string
          notes: string | null
          payment_method: string | null
          reminder_sent_at: string | null
          salon_id: string
          service_mode: string
          source: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          total_price: number
          travel_fee: number
          travel_km: number | null
          travel_minutes: number | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "appointments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      data_amigavel: { Args: { p_ts: string; p_tz?: string }; Returns: string }
      effective_price: {
        Args: {
          p_base: number
          p_on: string
          p_price_type: string
          p_salon: string
          p_service: string
        }
        Returns: number
      }
      finalize_appointment: {
        Args: {
          p_appointment: string
          p_discount?: number
          p_payment_method?: string
          p_splits?: Json
        }
        Returns: Json
      }
      format_home_address: { Args: { p: Json }; Returns: string }
      get_availability: {
        Args: {
          p_date: string
          p_duration: number
          p_ignore_appointment?: string
          p_member: string
          p_salon: string
        }
        Returns: string[]
      }
      get_invite: {
        Args: { p_token: string }
        Returns: {
          display_name: string
          email: string
          expired: boolean
          role: Database["public"]["Enums"]["member_role"]
          salon_name: string
          salon_slug: string
          status: string
        }[]
      }
      has_permission: {
        Args: { p_perm: string; p_salon: string }
        Returns: boolean
      }
      home_service_fee: {
        Args: { p_km: number; p_salon: string }
        Returns: number
      }
      home_travel_conflicts: {
        Args: { p_appointment: string; p_minutes: number }
        Returns: {
          client_name: string
          id: string
          starts_at: string
        }[]
      }
      instagram_handle: { Args: { p_raw: string }; Returns: string }
      is_platform_admin: { Args: never; Returns: boolean }
      is_salon_member: { Args: { p_salon: string }; Returns: boolean }
      marketing_winback: {
        Args: {
          p_inactive_days?: number
          p_salon: string
          p_window_days?: number
        }
        Returns: Json
      }
      my_appointments: {
        Args: { p_salon?: string }
        Returns: {
          ends_at: string
          id: string
          member_name: string
          salon_id: string
          salon_name: string
          services: string[]
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          total_price: number
        }[]
      }
      my_member_id: { Args: { p_salon: string }; Returns: string }
      normalize_br_phone: { Args: { p_raw: string }; Returns: string }
      pay_commission: {
        Args: {
          p_amount: number
          p_member: string
          p_payment_method?: string
          p_period_end: string
          p_period_start: string
          p_salon: string
        }
        Returns: Json
      }
      product_movement_stats: {
        Args: { p_salon: string; p_window_days?: number }
        Returns: {
          consumed_qty: number
          last_movement_at: string
          movements_count: number
          product_id: string
        }[]
      }
      public_appointments_by_phone: {
        Args: { p_phone: string; p_salon: string }
        Returns: {
          ends_at: string
          id: string
          member_name: string
          salon_id: string
          salon_name: string
          services: string[]
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          total_price: number
        }[]
      }
      public_campaign_discounts: {
        Args: { p_salon: string }
        Returns: {
          discount_percent: number
          service_id: string
        }[]
      }
      public_cancel_appointment: {
        Args: { p_appointment: string; p_phone?: string }
        Returns: {
          client_id: string | null
          created_at: string
          created_by: string | null
          ends_at: string
          home_address: string | null
          id: string
          inspiration_gallery_ids: string[]
          member_id: string
          notes: string | null
          payment_method: string | null
          reminder_sent_at: string | null
          salon_id: string
          service_mode: string
          source: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          total_price: number
          travel_fee: number
          travel_km: number | null
          travel_minutes: number | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "appointments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      public_cancel_waitlist: {
        Args: { p_id: string; p_phone?: string }
        Returns: undefined
      }
      public_home_address: {
        Args: { p_phone: string; p_salon: string }
        Returns: {
          cep: string
          city: string
          complement: string
          distance_km: number
          fee: number
          neighborhood: string
          state: string
          street: string
          street_number: string
        }[]
      }
      public_join_waitlist: {
        Args: {
          p_client_name: string
          p_client_phone: string
          p_date: string
          p_member?: string
          p_notes?: string
          p_salon: string
          p_service_ids: string[]
        }
        Returns: {
          client_id: string
          created_at: string
          id: string
          member_id: string | null
          notes: string | null
          preferred_date: string
          salon_id: string
          service_ids: string[]
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "appointment_waitlist"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      public_my_appointments: {
        Args: { p_phone?: string; p_salon: string }
        Returns: {
          ends_at: string
          id: string
          member_id: string
          member_name: string
          salon_id: string
          salon_name: string
          services: string[]
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          total_price: number
        }[]
      }
      public_my_waitlist: {
        Args: { p_phone?: string; p_salon: string }
        Returns: {
          created_at: string
          id: string
          member_name: string
          preferred_date: string
          services: string[]
          status: string
        }[]
      }
      public_needs_anamnesis: {
        Args: { p_client_id: string; p_phone?: string }
        Returns: boolean
      }
      public_professional_services: {
        Args: { p_salon: string }
        Returns: {
          member_id: string
          service_id: string
        }[]
      }
      public_professionals: {
        Args: { p_salon: string; p_service?: string }
        Returns: {
          bio: string
          color: string
          display_name: string
          id: string
          photo_url: string
        }[]
      }
      public_resale_products: {
        Args: { p_salon: string; p_service_ids?: string[] }
        Returns: {
          id: string
          linked: boolean
          name: string
          sale_price: number
          unit: string
        }[]
      }
      public_salon: {
        Args: { p_slug: string }
        Returns: {
          address: string
          address_visibility: string
          cep: string
          city: string
          color_theme: string
          complement: string
          facebook: string
          google_business: string
          home_extra_km_fee: number
          home_first_km_fee: number
          home_max_km: number
          home_service_enabled: boolean
          home_terms: string
          id: string
          instagram: string
          is_demo: boolean
          lat: number
          lng: number
          logo_url: string
          name: string
          neighborhood: string
          niche: Database["public"]["Enums"]["salon_niche"]
          phone: string
          slug: string
          state: string
          street: string
          street_number: string
          theme: Json
        }[]
      }
      public_save_anamnesis: {
        Args: {
          p_alert_summary?: string
          p_allergies?: string
          p_client_id: string
          p_consent_given: boolean
          p_consent_name?: string
          p_general_notes?: string
          p_has_cancer_treatment?: boolean
          p_has_coagulation_issue?: boolean
          p_has_diabetes?: boolean
          p_has_epilepsy?: boolean
          p_has_heart_condition?: boolean
          p_has_hypertension?: boolean
          p_has_thyroid?: boolean
          p_is_breastfeeding?: boolean
          p_is_pregnant?: boolean
          p_medications?: string
          p_phone?: string
          p_recent_procedures?: string
          p_skin_hair_notes?: string
        }
        Returns: undefined
      }
      public_service_categories: {
        Args: { p_salon: string }
        Returns: {
          id: string
          name: string
          sort_order: number
        }[]
      }
      public_services: {
        Args: { p_salon: string }
        Returns: {
          allows_home_service: boolean
          bring_own_tools: boolean
          category_id: string
          color: string
          description: string
          duration_min: number
          id: string
          name: string
          price: number
          price_type: string
        }[]
      }
      public_set_appointment_inspiration: {
        Args: {
          p_appointment: string
          p_gallery_ids: string[]
          p_phone?: string
        }
        Returns: undefined
      }
      receivable_today: { Args: { p_salon: string }; Returns: Json }
      redeem_package: {
        Args: { p_item: string; p_member?: string }
        Returns: Json
      }
      reopen_cash_session: { Args: { p_session: string }; Returns: Json }
      report_heatmap: {
        Args: { p_from: string; p_salon: string; p_to: string }
        Returns: Json
      }
      report_overview: {
        Args: { p_from: string; p_salon: string; p_to: string }
        Returns: Json
      }
      report_reactivation: {
        Args: { p_min_days?: number; p_salon: string }
        Returns: Json
      }
      public_queue_info: { Args: { p_salon: string; p_code?: string | null; p_services?: string[]; p_member?: string | null }; Returns: Json }
      public_queue_join: { Args: { p_salon: string; p_code: string | null; p_name: string; p_phone: string; p_services: string[]; p_member: string | null; p_device: string | null }; Returns: Json }
      public_queue_leave: { Args: { p_salon: string; p_device: string }; Returns: undefined }
      public_queue_mine: { Args: { p_salon: string; p_device: string }; Returns: Json | null }
      public_queue_on_my_way: { Args: { p_salon: string; p_device: string }; Returns: undefined }
      public_queue_push: { Args: { p_salon: string; p_device: string; p_token: string }; Returns: undefined }
      queue_add: { Args: { p_salon: string; p_name: string; p_phone: string | null; p_services: string[]; p_member?: string | null }; Returns: number }
      queue_board: { Args: { p_salon: string }; Returns: Json }
      queue_call_next: { Args: { p_salon: string; p_member: string; p_ticket?: string | null; p_force?: boolean }; Returns: Json }
      queue_close: { Args: { p_salon: string; p_dismiss?: boolean }; Returns: undefined }
      queue_member_set: { Args: { p_salon: string; p_member: string; p_on: boolean }; Returns: undefined }
      queue_new_code: { Args: { p_salon: string }; Returns: string }
      queue_open: { Args: { p_salon: string; p_members: string[] }; Returns: undefined }
      queue_recall: { Args: { p_ticket: string }; Returns: undefined }
      queue_remove: { Args: { p_ticket: string }; Returns: undefined }
      queue_skip: { Args: { p_ticket: string }; Returns: string }
      queue_start: { Args: { p_ticket: string; p_client?: string | null; p_new_client?: boolean }; Returns: string }
      queue_tv: { Args: { p_salon: string }; Returns: Json }
      reset_demo_salon: { Args: { p_salon: string }; Returns: undefined }
      reverse_cash_transaction: { Args: { p_tx: string }; Returns: Json }
      revoke_invite: { Args: { p_id: string }; Returns: undefined }
      salon_access_status: {
        Args: { p_slug: string }
        Returns: {
          current_period_end: string
          effective_plan: string
          has_access: boolean
          pending_plan: string
          plan: string
          status: string
          trial_ends_at: string
        }[]
      }
      segments_conflict: {
        Args: { p_end: string; p_member: string; p_start: string }
        Returns: boolean
      }
      sell_package: {
        Args: {
          p_client: string
          p_payment_method?: string
          p_salon: string
          p_template: string
        }
        Returns: {
          client_id: string
          created_at: string
          expires_at: string
          id: string
          name: string
          price: number
          purchased_at: string
          salon_id: string
          sold_by: string | null
          status: string
          template_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "client_packages"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      send_appointment_reminders: { Args: never; Returns: undefined }
      service_insights: {
        Args: { p_salon: string; p_window_days?: number }
        Returns: {
          avg_commission: number
          bookings: number
          last_booked: string
          revenue: number
          service_id: string
        }[]
      }
      set_appointment_travel: {
        Args: {
          p_appointment: string
          p_confirm?: boolean
          p_km: number
          p_minutes?: number
        }
        Returns: Json
      }
      upcoming_birthdays: {
        Args: { p_days?: number; p_salon: string }
        Returns: Json
      }
      whatsapp_claim_next: {
        Args: { p_max?: number }
        Returns: {
          appointment_id: string | null
          attempts: number
          body: string
          client_id: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["whatsapp_message_kind"]
          last_error: string | null
          phone: string
          provider_message_id: string | null
          salon_id: string
          scheduled_for: string
          sent_at: string | null
          skip_reason: string | null
          status: Database["public"]["Enums"]["whatsapp_outbox_status"]
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "whatsapp_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      whatsapp_classify: { Args: { p_body: string }; Returns: string }
      whatsapp_daily_allowance: {
        Args: { p_daily_cap: number; p_ramp_started_at: string }
        Returns: number
      }
      whatsapp_drain: { Args: never; Returns: undefined }
      whatsapp_enqueue: {
        Args: {
          p_appointment_id: string
          p_delay?: string
          p_kind: Database["public"]["Enums"]["whatsapp_message_kind"]
        }
        Returns: undefined
      }
      whatsapp_enqueue_reminders: { Args: never; Returns: number }
      whatsapp_enqueue_reviews: { Args: never; Returns: number }
      whatsapp_handle_inbound: {
        Args: {
          p_body: string
          p_instance_name: string
          p_phone_raw: string
          p_provider_message_id?: string
        }
        Returns: Json
      }
      whatsapp_kind_iniciada: {
        Args: { p_kind: Database["public"]["Enums"]["whatsapp_message_kind"] }
        Returns: boolean
      }
      whatsapp_late_send: { Args: { p_appointment: string }; Returns: Json }
      whatsapp_mark_result: {
        Args: {
          p_error?: string
          p_id: string
          p_ok: boolean
          p_provider_message_id?: string
        }
        Returns: undefined
      }
      whatsapp_normalize_text: { Args: { p_raw: string }; Returns: string }
      whatsapp_notify_salon: {
        Args: {
          p_appointment_id: string
          p_body: string
          p_salon_id: string
          p_title: string
          p_type?: string
        }
        Returns: undefined
      }
      whatsapp_render: {
        Args: {
          p_appointment_id: string
          p_kind: Database["public"]["Enums"]["whatsapp_message_kind"]
        }
        Returns: string
      }
      whatsapp_render_winback: {
        Args: {
          p_client_id: string
          p_cupom?: string
          p_desconto?: number
          p_kind: Database["public"]["Enums"]["whatsapp_message_kind"]
          p_salon_id: string
        }
        Returns: string
      }
      whatsapp_reply: {
        Args: {
          p_appointment_id: string
          p_body: string
          p_client_id: string
          p_kind: Database["public"]["Enums"]["whatsapp_message_kind"]
          p_phone: string
          p_salon_id: string
        }
        Returns: undefined
      }
      whatsapp_rodape: {
        Args: {
          p_client: string
          p_kind: Database["public"]["Enums"]["whatsapp_message_kind"]
        }
        Returns: string
      }
      whatsapp_unstick: { Args: never; Returns: undefined }
      whatsapp_winback_send: {
        Args: {
          p_bucket: string
          p_campaign?: string
          p_client: string
          p_salon: string
        }
        Returns: Json
      }
    }
    Enums: {
      appointment_status:
        | "pending"
        | "confirmed"
        | "in_progress"
        | "completed"
        | "cancelled"
        | "no_show"
      cash_tx_type: "income" | "expense"
      member_role: "owner" | "manager" | "professional" | "receptionist"
      salon_niche: "feminino" | "barbearia" | "estetica" | "neutro"
      stock_movement_type: "in" | "out" | "adjustment"
      whatsapp_instance_status:
        | "disconnected"
        | "connecting"
        | "connected"
        | "paused"
      whatsapp_message_kind:
        | "booking_receipt"
        | "thank_you"
        | "reminder_confirm"
        | "review_request"
        | "opt_out_ack"
        | "confirm_ack"
        | "decline_ack"
        | "opt_in_ack"
        | "winback_no_show"
        | "winback_cancelled"
        | "winback_inactive"
        | "home_request"
        | "home_confirmed"
        | "late_nudge"
        | "home_quote"
      whatsapp_outbox_status:
        | "queued"
        | "sending"
        | "sent"
        | "failed"
        | "skipped"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      appointment_status: [
        "pending",
        "confirmed",
        "in_progress",
        "completed",
        "cancelled",
        "no_show",
      ],
      cash_tx_type: ["income", "expense"],
      member_role: ["owner", "manager", "professional", "receptionist"],
      salon_niche: ["feminino", "barbearia", "estetica", "neutro"],
      stock_movement_type: ["in", "out", "adjustment"],
      whatsapp_instance_status: [
        "disconnected",
        "connecting",
        "connected",
        "paused",
      ],
      whatsapp_message_kind: [
        "booking_receipt",
        "thank_you",
        "reminder_confirm",
        "review_request",
        "opt_out_ack",
        "confirm_ack",
        "decline_ack",
        "opt_in_ack",
        "winback_no_show",
        "winback_cancelled",
        "winback_inactive",
        "home_request",
        "home_confirmed",
        "home_quote",
        "late_nudge",
      ],
      whatsapp_outbox_status: [
        "queued",
        "sending",
        "sent",
        "failed",
        "skipped",
      ],
    },
  },
} as const
