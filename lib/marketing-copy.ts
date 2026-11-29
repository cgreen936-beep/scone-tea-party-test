export interface MarketingDrafts {
  plan: string[];
  facebook: string;
  instagram: string;
  gmail: string;
  sourceNote: string;
}

export function localMarketing(input: { menuNames: string[]; quietDates: string[] }): MarketingDrafts {
  const featured = input.menuNames.slice(0, 4);
  const offer = featured.length > 0 ? featured.join(", ") : "afternoon tea and sandwich platters";
  const quiet = input.quietDates.length > 0 ? input.quietDates.slice(0, 3).join(", ") : "the midweek dates with no bookings";
  return {
    plan: [
      `Lead with ${offer}.`,
      `Use ${quiet} for a quieter-date offer to local offices.`,
      "Keep the post about the food and the Silverdale van. Do not invent prices that are not on the menu.",
    ],
    facebook: `Scone Tea Party Ltd is taking office orders. This week we are highlighting ${offer}. Message the page if you would like a delivery from Silverdale or collection at Knutton.`,
    instagram: `Office trays from Scone Tea Party Ltd. ${offer}. Collection at Knutton, or we can deliver from Silverdale.\n\n#SconeTeaParty #StaffordshireCatering #OfficeLunch #AfternoonTea`,
    gmail: `Hello,\n\nScone Tea Party Ltd can cover a staff lunch or afternoon tea. We are highlighting ${offer}. ${quiet} still has room if you want a quieter date.\n\nReply with a headcount and a delivery window and I will send a menu.\n\nSarah\nScone Tea Party Ltd\nhttps://www.sconeteaparty.co.uk/`,
    sourceNote: "Local draft from the saved menu. No customer names are included.",
  };
}

export function localGuardian(input: { warnings: string[]; orderCount: number; shortStock: number }): { paragraphs: string[]; points: string[] } {
  const points = input.warnings.slice(0, 5);
  if (points.length === 0) points.push("No clash, stock, or margin warning is waiting on the loaded book.");
  const short = input.shortStock > 0
    ? `${input.shortStock} ingredient lines are short for the booked dates. Open the shopping list before the next run.`
    : "No ingredient line is short for the booked dates.";
  return {
    paragraphs: [
      `Guardian check across ${input.orderCount} loaded orders and ${input.warnings.length} warnings. ${short}`,
      "Sarah stays at £100 on an open day. A driver is suggested only for a clash, overlapping windows, or a genuinely large order. Spaced modest slots stay with Sarah.",
    ],
    points,
  };
}
