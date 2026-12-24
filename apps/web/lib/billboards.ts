export type BillboardStatus = "available" | "booked" | "maintenance";

export interface BillboardImage {
  id?: string;
  url: string;
  isPrimary?: boolean;
  sortOrder?: number;
}

export interface Billboard {
  id: string;
  slug?: string;
  name: string;
  address: string;
  city: string;
  neighborhood: string;
  category: string;
  status: BillboardStatus;
  size: string;
  type: string;
  monthlyPrice: number;
  weeklyPrice: number;
  visibility: string;
  rating: number;
  reviews: number;
  dailyReach: number;
  image: string;
  /** All owner-uploaded photos, primary first. `image` mirrors images[0]. */
  images?: BillboardImage[];
  lat: number;
  lng: number;
  tags: string[];
  /** Owner-set minimum booking duration label, e.g. "1 month" (API only). */
  minBookingDuration?: string | null;
  visibilityLabel?: string | null;
  designGuidelines?: {
    resolution: string | null;
    aspectRatio: string | null;
    maxFileSizeMb: number;
    allowedFileTypes: string[];
    notes: string | null;
  } | null;
  /** Booking windows that block inventory (live API only). */
  bookings?: Array<{
    startDate: string;
    endDate: string;
    status: string;
  }>;
}

export interface BillboardBadge {
  label: "Available" | "Booked" | "Maintenance";
  /** Status tone shared with the map pin: available / booked / maintenance. */
  tone: BillboardStatus;
}

/**
 * Badge labels for browse cards and the map preview card. A pure
 * rendering of `billboard.status`, which the API derives server-side
 * (effectiveStatus via deriveEffectiveStatus): maintenance wins, then
 * booked (blocking bookings fully cover the current IST calendar month),
 * else available. The client must never reinterpret status on its own.
 */
export function getBillboardBadge(
  billboard: Pick<Billboard, "status">,
): BillboardBadge {
  if (billboard.status === "maintenance") {
    return { label: "Maintenance", tone: "maintenance" };
  }
  if (billboard.status === "booked") {
    return { label: "Booked", tone: "booked" };
  }
  return { label: "Available", tone: "available" };
}

/**
 * Single source of truth for billboard status colours on the browse map:
 * pins (MapInner) and the legend (browse page) both read this, so they
 * can never drift apart.
 */
export const BILLBOARD_STATUS_COLORS: Record<BillboardStatus, string> = {
  available: "var(--primary)",
  booked: "#d4d4d8",
  maintenance: "#fbbf24",
};

const img = (seed: string, w = 800, h = 600) =>
  `https://images.unsplash.com/photo-${seed}?auto=format&fit=crop&w=${w}&h=${h}&q=80`;

export const BILLBOARDS: Billboard[] = [
  {
    id: "times-square-plaza",
    name: "Times Square Plaza",
    address: "245 Broadway",
    city: "New York, NY",
    neighborhood: "Downtown",
    category: "Downtown",
    status: "available",
    size: "14×48 ft",
    type: "LED",
    monthlyPrice: 8400,
    weeklyPrice: 2400,
    visibility: "High Traffic",
    rating: 4.9,
    reviews: 128,
    dailyReach: 52000,
    image: img("1519501025264-65ba15a82390"),
    lat: 40.758,
    lng: -73.9855,
    tags: ["Outdoor", "High Visibility", "Digital"],
  },
  {
    id: "i95-northbound",
    name: "I-95 Northbound Exit 12",
    address: "Highway 95",
    city: "North County",
    neighborhood: "Highway 95",
    category: "Highway",
    status: "booked",
    size: "20×60 ft",
    type: "Digital",
    monthlyPrice: 13300,
    weeklyPrice: 3800,
    visibility: "Freeway",
    rating: 4.7,
    reviews: 84,
    dailyReach: 78000,
    image: img("1503023345310-bd7c1de61c7d"),
    lat: 40.7648,
    lng: -73.9808,
    tags: ["Outdoor", "Freeway", "Digital"],
  },
  {
    id: "midtown-led-tower",
    name: "Midtown LED Tower",
    address: "5th Ave",
    city: "New York, NY",
    neighborhood: "Midtown",
    category: "Downtown",
    status: "available",
    size: "16×50 ft",
    type: "LED",
    monthlyPrice: 10150,
    weeklyPrice: 2900,
    visibility: "Skyline",
    rating: 4.9,
    reviews: 96,
    dailyReach: 61000,
    image: img("1477959858617-67f85cf4f1df"),
    lat: 40.7549,
    lng: -73.984,
    tags: ["Outdoor", "Skyline", "LED"],
  },
  {
    id: "sunset-blvd-digital",
    name: "Sunset Blvd Digital",
    address: "Sunset Blvd",
    city: "Los Angeles, CA",
    neighborhood: "Sunset Blvd",
    category: "Downtown",
    status: "available",
    size: "14×48 ft",
    type: "Digital",
    monthlyPrice: 6300,
    weeklyPrice: 1800,
    visibility: "Nightlife",
    rating: 4.6,
    reviews: 72,
    dailyReach: 44000,
    image: img("1502920917128-1aa500764cbd"),
    lat: 40.7712,
    lng: -73.9903,
    tags: ["Outdoor", "Nightlife", "Digital"],
  },
  {
    id: "downtown-led-hub",
    name: "Downtown LED Hub",
    address: "Market St",
    city: "San Francisco, CA",
    neighborhood: "SoMa",
    category: "Downtown",
    status: "booked",
    size: "20×60 ft",
    type: "LED",
    monthlyPrice: 11200,
    weeklyPrice: 3200,
    visibility: "Premium",
    rating: 4.8,
    reviews: 141,
    dailyReach: 68000,
    image: img("1449034446853-66c86144b0ad"),
    lat: 40.7681,
    lng: -73.9819,
    tags: ["Premium", "Outdoor", "LED"],
  },
  {
    id: "brooklyn-bridge-view",
    name: "Brooklyn Bridge View",
    address: "DUMBO",
    city: "Brooklyn, NY",
    neighborhood: "DUMBO",
    category: "Suburbs",
    status: "available",
    size: "12×36 ft",
    type: "Static",
    monthlyPrice: 5775,
    weeklyPrice: 1650,
    visibility: "Waterfront",
    rating: 4.5,
    reviews: 58,
    dailyReach: 32000,
    image: img("1518391846015-55a9cc003b25"),
    lat: 40.7789,
    lng: -73.9692,
    tags: ["Outdoor", "Waterfront"],
  },
];

export function getBillboard(id: string): Billboard | undefined {
  return BILLBOARDS.find((b) => b.id === id);
}
