export const CHANNELS = [
  { city: "pune", name: "Baner", slug: "baner", lat: 18.559, lng: 73.7868 },
  { city: "pune", name: "Balewadi", slug: "balewadi", lat: 18.5758, lng: 73.7676 },
  { city: "pune", name: "Aundh", slug: "aundh", lat: 18.558, lng: 73.8075 },
  { city: "pune", name: "Kothrud", slug: "kothrud", lat: 18.5074, lng: 73.8077 },
  { city: "pune", name: "Viman Nagar", slug: "viman-nagar", lat: 18.5679, lng: 73.9143 },
  { city: "pune", name: "Kharadi", slug: "kharadi", lat: 18.5515, lng: 73.9348 },
  { city: "pune", name: "Magarpatta City", slug: "magarpatta-city", lat: 18.5158, lng: 73.9272 },
  { city: "pcmc", name: "Hinjewadi Ph 1", slug: "hinjewadi-ph-1", lat: 18.5913, lng: 73.7389 },
  { city: "pcmc", name: "Hinjewadi Ph 2", slug: "hinjewadi-ph-2", lat: 18.5892, lng: 73.7116 },
  { city: "pcmc", name: "Wakad", slug: "wakad", lat: 18.5987, lng: 73.7615 },
  { city: "pcmc", name: "Pimple Saudagar", slug: "pimple-saudagar", lat: 18.5987, lng: 73.7978 },
  { city: "pcmc", name: "Pimple Nilakh", slug: "pimple-nilakh", lat: 18.5877, lng: 73.7819 },
  { city: "pcmc", name: "Ravet", slug: "ravet", lat: 18.6476, lng: 73.7481 },
  { city: "pcmc", name: "Pimpri", slug: "pimpri", lat: 18.6298, lng: 73.7997 },
  { city: "pcmc", name: "Chinchwad", slug: "chinchwad", lat: 18.6279, lng: 73.7997 },
] as const;

export const UNVERIFIED_ACTIVE_LIMIT = 2;
export const SCAM_WARNING =
  "Never pay token money or gate-pass fees before visiting in person.";

export const PG_SHARING_OPTIONS = [
  { id: "single", label: "Single Room" },
  { id: "double", label: "Double Sharing" },
  { id: "triple", label: "Triple Sharing" },
  { id: "four_plus", label: "4+ Sharing / Dorm" },
] as const;

export const PG_OCCUPANT_OPTIONS = [
  { id: "any", label: "Students & Working" },
  { id: "student", label: "Students Only" },
  { id: "working", label: "Working Professionals" },
] as const;

export const PG_MEAL_OPTIONS = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "dinner", label: "Dinner" },
] as const;

export const PG_SERVICES_LIST = [
  { id: "wifi", label: "High-Speed Wi-Fi", icon: "📶" },
  { id: "ac", label: "AC Room", icon: "❄️" },
  { id: "housekeeping", label: "Daily Housekeeping", icon: "🧹" },
  { id: "laundry", label: "Laundry Service", icon: "🧺" },
  { id: "washing_machine", label: "Washing Machine", icon: "🫧" },
  { id: "fridge", label: "Refrigerator", icon: "🧊" },
  { id: "geyser", label: "Hot Water / Geyser", icon: "🚿" },
  { id: "attached_bath", label: "Attached Bathroom", icon: "🚽" },
  { id: "power_backup", label: "Power Backup", icon: "🔋" },
  { id: "cctv", label: "CCTV & Security", icon: "📹" },
  { id: "parking", label: "2W / 4W Parking", icon: "🛵" },
  { id: "study_table", label: "Study Table & Chair", icon: "🪑" },
] as const;

export const PG_RULES_LIST = [
  { id: "no_curfew", label: "No Gate Curfew" },
  { id: "visitors_allowed", label: "Visitors Allowed" },
  { id: "no_smoking", label: "No Smoking" },
  { id: "no_alcohol", label: "No Drinking" },
  { id: "veg_only", label: "Veg Food Only" },
] as const;
