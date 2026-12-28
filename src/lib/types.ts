export type UserRole = "member" | "admin";
export type ListingStatus = "pending_review" | "published" | "rejected" | "filled";
export type ListingCategory = "flat" | "pg";
export type RoomType = "private" | "shared" | "master" | "full_flat";
export type FurnishingType = "unfurnished" | "semi_furnished" | "fully_furnished";
export type GenderPref = "any" | "male" | "female";

export type AiRiskLevel = "low" | "medium" | "high";
export type SourceType = "user" | "osm_public" | "admin_import";

export interface PgRoomOption {
  sharing: string;
  rent: number;
  deposit: number;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  verified: boolean;
  is_banned: boolean;
}

export interface ListingPhoto {
  id: number;
  listing_id: number;
  storage_path: string;
  public_url: string;
  sort_order: number;
}

export interface Listing {
  id: number;
  owner_id: string;
  channel_slug: string;
  area_name?: string | null;
  title: string;
  description: string;
  room_type: RoomType;
  gender_pref: GenderPref;
  furnishing: FurnishingType;
  rent: number;
  deposit: number;
  vacancies: number;
  is_broker: boolean;
  hide_contact: boolean;
  address_line1: string;
  address_line2: string | null;
  landmark: string;
  pincode: string;
  city: string;
  state: string;
  country: string;
  latitude: number | null;
  longitude: number | null;
  available_from: string;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  status: ListingStatus;
  rejection_reason: string | null;
  telegram_message_id: number | null;
  listing_category?: ListingCategory;
  pg_sharing?: string | null;
  pg_occupant?: string | null;
  pg_food_included?: boolean;
  pg_meals?: string[];
  pg_services?: string[];
  pg_rules?: string[];
  pg_gate_closing?: string | null;
  pg_room_options?: PgRoomOption[];
  ai_risk_level?: AiRiskLevel | null;
  ai_risk_reasons?: string[];
  ai_checked_at?: string | null;
  source_type?: SourceType;
  source_ref?: string | null;
  is_unclaimed?: boolean;
  created_at: string;
  listing_photos?: ListingPhoto[];
  profiles?: { full_name?: string; verified: boolean } | null;
}

export interface ContactRequest {
  id: number;
  listing_id: number;
  requester_id: string;
  intro_message: string;
  status: "pending" | "approved" | "declined";
  created_at: string;
}

export interface SeekerProfile {
  user_id: string;
  full_name: string;
  city?: string | null;
  preferred_areas: string[];
  max_budget: number;
  room_type: RoomType;
  gender: GenderPref;
  move_in_date: string | null;
  about: string;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  is_active: boolean;
  updated_at: string;
  profiles?: { verified: boolean } | null;
}
