import { CHANNELS } from "./constants";
import { fmtINR } from "./format";

export type ServiceMode = "home_visit" | "shop" | "both";
export type PricingUnit = "per_visit" | "per_hour" | "monthly" | "varies";
export type ServiceGenderTag = "any" | "female" | "male";
export type ServiceStatus = "pending_review" | "live" | "hidden";

export const SERVICE_CATEGORY_GROUPS = [
  "Daily Help",
  "Repairs & Home",
  "Personal Care & Local",
  "Essentials & Nearby",
] as const;

export type ServiceCategoryGroup = (typeof SERVICE_CATEGORY_GROUPS)[number];

export interface ServiceCategoryDef {
  id: string;
  label: string;
  group: ServiceCategoryGroup;
  icon: string;
}

export const SERVICE_CATEGORIES: readonly ServiceCategoryDef[] = [
  // Daily Help
  { id: "maid_housekeeping", label: "Maid / Housekeeping", group: "Daily Help", icon: "🧹" },
  { id: "cook_home_chef", label: "Cook / Home Chef", group: "Daily Help", icon: "🍳" },
  { id: "tiffin_mess", label: "Tiffin / Mess Service", group: "Daily Help", icon: "🍱" },
  { id: "laundry_ironing", label: "Laundry / Ironing", group: "Daily Help", icon: "🧺" },
  // Repairs & Home
  { id: "plumber", label: "Plumber", group: "Repairs & Home", icon: "🔧" },
  { id: "electrician", label: "Electrician", group: "Repairs & Home", icon: "⚡" },
  { id: "carpenter", label: "Carpenter", group: "Repairs & Home", icon: "🪚" },
  { id: "ac_appliance_repair", label: "AC / Appliance Repair", group: "Repairs & Home", icon: "❄️" },
  { id: "water_purifier_ro", label: "Water Purifier / RO", group: "Repairs & Home", icon: "💧" },
  { id: "deep_cleaning", label: "Deep Cleaning", group: "Repairs & Home", icon: "✨" },
  { id: "pest_control", label: "Pest Control", group: "Repairs & Home", icon: "🛡️" },
  { id: "shifting_movers", label: "Shifting / Movers", group: "Repairs & Home", icon: "🚚" },
  // Personal Care & Local
  { id: "salon_barber", label: "Salon / Barber", group: "Personal Care & Local", icon: "💇" },
  { id: "beauty_parlour", label: "Beauty Parlour", group: "Personal Care & Local", icon: "💅" },
  { id: "tailor", label: "Tailor", group: "Personal Care & Local", icon: "🧵" },
  // Essentials & Nearby
  { id: "hospital_clinic", label: "Hospital / Clinic", group: "Essentials & Nearby", icon: "🏥" },
  { id: "pharmacy", label: "Medical / Pharmacy", group: "Essentials & Nearby", icon: "💊" },
  { id: "bank_atm", label: "Bank / ATM", group: "Essentials & Nearby", icon: "🏦" },
  { id: "grocery_supermarket", label: "Grocery / Supermarket", group: "Essentials & Nearby", icon: "🛒" },
  { id: "restaurant_cafe", label: "Restaurant / Cafe / Mess", group: "Essentials & Nearby", icon: "🍽️" },
  { id: "bakery_dairy", label: "Bakery / Dairy / Sweets", group: "Essentials & Nearby", icon: "🥐" },
  { id: "gym_fitness", label: "Gym / Fitness", group: "Essentials & Nearby", icon: "🏋️" },
  { id: "school_coaching", label: "School / Coaching / Library", group: "Essentials & Nearby", icon: "🎓" },
  { id: "hardware_electronics", label: "Hardware / Electronics", group: "Essentials & Nearby", icon: "🔌" },
  { id: "auto_bike_repair", label: "Bike / Car Repair & Fuel", group: "Essentials & Nearby", icon: "🏍️" },
  { id: "courier_print", label: "Courier / Print / Stationery", group: "Essentials & Nearby", icon: "📦" },
  { id: "clothing_footwear", label: "Clothing / Footwear / Optical", group: "Essentials & Nearby", icon: "👕" },
  { id: "pet_care", label: "Pet Shop / Vet", group: "Essentials & Nearby", icon: "🐾" },
  { id: "other_service", label: "Other Service / Local Shop", group: "Essentials & Nearby", icon: "🛠️" },
] as const;

export const SERVICE_LANGUAGES = [
  "Marathi",
  "Hindi",
  "English",
  "Kannada",
  "Telugu",
  "Tamil",
  "Gujarati",
] as const;

export const SERVICE_SAFETY_WARNING =
  "Verify ID at the door and agree on charges before work starts.";

export interface ServiceProvider {
  id: string;
  owner_id: string;
  category: string;
  business_name: string;
  description: string;
  service_mode: ServiceMode;
  areas_served: string[];
  starting_price: number | null;
  pricing_unit: PricingUnit;
  timings: string | null;
  experience_years: number | null;
  languages: string[];
  gender_tag: ServiceGenderTag;
  address_line1: string | null;
  landmark: string | null;
  pincode: string | null;
  city: string;
  state: string;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  whatsapp: string | null;
  email?: string | null;
  hide_contact: boolean;
  status: ServiceStatus;
  is_verified: boolean;
  report_count: number;
  telegram_message_id: string | null;
  ai_risk_level?: "low" | "medium" | "high" | null;
  ai_risk_reasons?: string[];
  ai_checked_at?: string | null;
  source_type?: "user" | "osm_public" | "admin_import";
  source_ref?: string | null;
  is_unclaimed?: boolean;
  created_at: string;
  updated_at: string;
  avg_rating?: number;
  review_count?: number;
}

export interface ServiceContactRequest {
  id: string;
  service_id: string;
  requester_id: string;
  message: string;
  status: "pending" | "approved" | "declined";
  created_at: string;
  profiles?: { full_name: string; email: string; verified?: boolean } | null;
  service_providers?: { id: string; business_name: string; category: string } | null;
}

export interface ServiceReview {
  id: string;
  service_id: string;
  reviewer_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  profiles?: { full_name: string; verified?: boolean } | null;
}

export interface ServiceReport {
  id: string;
  service_id: string;
  reporter_id: string;
  reason: string;
  created_at: string;
  profiles?: { full_name: string; email: string } | null;
  service_providers?: { id: string; business_name: string; status: ServiceStatus } | null;
}

export interface ServiceSeeker {
  id: string;
  user_id: string;
  full_name: string;
  service_category: string;
  custom_service_name: string | null;
  area: string;
  budget: number | null;
  pricing_unit: PricingUnit;
  needed_by: string | null;
  details: string;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  profiles?: { verified: boolean } | null;
}

export function getServiceCategory(id: string): ServiceCategoryDef {
  return (
    SERVICE_CATEGORIES.find((c) => c.id === id) || {
      id,
      label: id.replace(/_/g, " "),
      group: "Personal Care & Local",
      icon: "🛠️",
    }
  );
}

export function serviceModeLabel(mode: ServiceMode | string): string {
  switch (mode) {
    case "home_visit":
      return "Home Visit";
    case "shop":
      return "Shop / Studio";
    case "both":
      return "Home Visit & Shop";
    default:
      return mode;
  }
}

export function pricingUnitLabel(unit: PricingUnit | string): string {
  switch (unit) {
    case "per_visit":
      return "visit";
    case "per_hour":
      return "hour";
    case "monthly":
      return "month";
    case "varies":
      return "varies";
    default:
      return unit;
  }
}

export function formatServicePrice(
  startingPrice: number | null | undefined,
  unit: PricingUnit | string
): string {
  if (unit === "varies" || startingPrice == null || startingPrice <= 0) {
    return "Price varies";
  }
  return `${fmtINR(startingPrice)} / ${pricingUnitLabel(unit)}`;
}

export function serviceGenderLabel(tag: ServiceGenderTag | string): string {
  switch (tag) {
    case "female":
      return "Female Staff / Women-focused";
    case "male":
      return "Male Staff / Men-focused";
    default:
      return "Any";
  }
}

export function areaSlugToName(slug: string): string {
  return CHANNELS.find((c) => c.slug === slug)?.name || slug;
}

export function formatServicePublicAddress(
  s: Pick<ServiceProvider, "landmark" | "city" | "state" | "pincode" | "areas_served">
): string {
  const parts = [
    s.landmark ? `Near ${s.landmark}` : "",
    s.city ? `${s.city}${s.state ? `, ${s.state}` : ""}${s.pincode ? ` - ${s.pincode}` : ""}` : "",
  ].filter(Boolean);
  if (parts.length > 0) return parts.join(", ");
  if (s.areas_served && s.areas_served.length > 0) {
    return s.areas_served.slice(0, 3).map(areaSlugToName).join(", ") + ", Pune";
  }
  return "Pune & PCMC";
}

export function formatServiceFullAddress(
  s: Pick<ServiceProvider, "address_line1" | "landmark" | "city" | "state" | "pincode">
): string {
  return [
    s.address_line1 || "",
    s.landmark ? `Landmark: ${s.landmark}` : "",
    `${s.city || "Pune"}, ${s.state || "Maharashtra"}${s.pincode ? ` - ${s.pincode}` : ""}`,
  ]
    .filter(Boolean)
    .join(", ");
}

export function googleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

export function maskServiceForPublic(
  service: ServiceProvider,
  canSeePrivate: boolean
): ServiceProvider {
  if (canSeePrivate || !service.hide_contact) {
    return service;
  }
  return {
    ...service,
    phone: null,
    whatsapp: null,
    address_line1: null,
  };
}
