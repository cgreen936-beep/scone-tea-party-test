export interface WixAnalyticsView {
  orderCount: number;
  activeCount: number;
  canceledCount: number;
  sales: number;
  missingPrice: number;
  popular: Array<{ name: string; quantity: number }>;
  trafficNote: string;
}

export function summariseWixOrders(
  orders: Array<{ source?: string; orderStatus?: string; lineItems: Array<{ name: string; quantity: number; unitPrice: number }> }>,
  menuPrices?: Map<string, number>,
): WixAnalyticsView {
  const rows = orders.filter((order) => order.source === "WIX_BOOKING");
  const active = rows.filter((order) => order.orderStatus !== "CANCELED");
  let missingPrice = 0;
  const sales = Math.round(active.reduce((sum, order) => sum + order.lineItems.reduce((lineSum, line) => {
    const menuPrice = menuPrices?.get(line.name.trim().toLowerCase()) ?? 0;
    const unit = line.unitPrice > 0 ? line.unitPrice : menuPrice;
    if (!(line.unitPrice > 0) && !(menuPrice > 0)) missingPrice += 1;
    return lineSum + line.quantity * unit;
  }, 0), 0) * 100) / 100;
  const counts = new Map<string, number>();
  for (const order of active) {
    for (const line of order.lineItems) {
      counts.set(line.name, (counts.get(line.name) ?? 0) + line.quantity);
    }
  }
  const popular = [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "en-GB"))
    .slice(0, 5)
    .map(([name, quantity]) => ({ name, quantity }));
  return {
    orderCount: rows.length,
    activeCount: active.length,
    canceledCount: rows.length - active.length,
    sales,
    missingPrice,
    popular,
    trafficNote: "Traffic, sessions, and page views are not in the saved Wix file, so this desk does not show them.",
  };
}
