// Tailwind chip classes for the "type" enum column. Full static class strings
// (not interpolated) so Tailwind's JIT compiler picks them up at build time.
export const ENUM_CHIP_CLASS: Record<string, string> = {
  capsule: "bg-green-100 text-green-800",
  drip: "bg-yellow-100 text-yellow-800",
  espresso: "bg-pink-100 text-pink-800",
};

export const ENUM_CHIP_FALLBACK = "bg-gray-100 text-gray-700";
