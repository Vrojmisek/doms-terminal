const ACTIVE = new Set(['New', 'PartiallyFilled']);

export function isActivePlainLimit(order) {
  const type = order?.type ?? order?.orderType;
  const status = order?.status ?? order?.orderStatus;
  const stop = order?.stopType ?? order?.stopOrderType;
  return type === 'Limit' && ACTIVE.has(status) && (!stop || stop === 'UNKNOWN') &&
    !Number(order.triggerPrice) && Number.isFinite(Number(order.price)) && Number(order.price) > 0;
}
