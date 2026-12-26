// Deno mirror of src/lib/additionalTrades.ts (slugs) plus weather relevance for the new industries.
export const ADDITIONAL_TRADE_SLUGS: readonly string[] = [
  "septic",
  "tree_care",
  "property_maintenance",
  "water_treatment",
  "windows_glass",
  "security_alarm",
  "towing_roadside",
  "remodeling",
  "snow_removal",
  "fire_protection",
  "chimney",
  "insulation",
  "exterior_cleaning",
  "fencing_deck",
  "junk_removal",
  "moving",
  "concrete_masonry",
  "siding",
  "drywall_tile",
  "paving",
  "excavation",
  "irrigation",
  "elevator",
];

/** NWS alert event -> additional industries it matters for. */
export const ADDITIONAL_WEATHER_TRADES: Readonly<Record<string, readonly string[]>> = {
  "Tornado Warning": [
    "tree_care",
    "windows_glass",
    "fencing_deck"
  ],
  "Severe Thunderstorm Warning": [
    "tree_care",
    "windows_glass",
    "fencing_deck"
  ],
  "Hurricane Warning": [
    "tree_care",
    "windows_glass",
    "fencing_deck"
  ],
  "Hurricane Watch": [
    "tree_care",
    "windows_glass"
  ],
  "Tropical Storm Warning": [
    "tree_care",
    "fencing_deck"
  ],
  "High Wind Warning": [
    "tree_care",
    "fencing_deck"
  ],
  "Flash Flood Warning": [
    "septic",
    "water_treatment"
  ],
  "Flood Warning": [
    "septic",
    "water_treatment"
  ],
  "Winter Storm Warning": [
    "snow_removal",
    "tree_care",
    "towing_roadside"
  ],
  "Ice Storm Warning": [
    "snow_removal",
    "tree_care",
    "towing_roadside"
  ],
  "Hard Freeze Warning": [
    "water_treatment"
  ],
  "Extreme Cold Warning": [
    "water_treatment",
    "towing_roadside"
  ]
};

export const ADDITIONAL_PRIORITY_NOTES: Readonly<Record<string, string>> = {
  "tree_care": "Prioritize fallen or hanging trees; anything touching power lines goes to the utility and 911 first.",
  "windows_glass": "Prioritize broken windows and unsecured openings.",
  "fencing_deck": "Prioritize downed fences and damaged decks that leave a property unsafe.",
  "septic": "Prioritize backups and overflow calls.",
  "water_treatment": "Prioritize no-water and contaminated-water calls.",
  "snow_removal": "Prioritize access routes, entrances and priority-contract sites.",
  "towing_roadside": "Prioritize stranded drivers in unsafe or exposed locations."
};
