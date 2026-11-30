const { OrderValidationError, toCents, fromCents } = require('./orderMoney');

function ticketGrossAmount(items = []) {
    const cents = items.reduce((sum, item) => {
        const price = item.price_at_time ?? item.price ?? 0;
        const quantity = Number(item.quantity ?? 0);
        if (!Number.isFinite(quantity) || quantity <= 0) {
            throw new OrderValidationError('Split ticket item quantity must be greater than zero.');
        }
        if (toCents(price) < 0) {
            throw new OrderValidationError('Split ticket item price cannot be negative.');
        }
        return sum + Math.round(toCents(price) * quantity);
    }, 0);
    return fromCents(cents);
}

function allocateAmountByWeights(weights, totalAmount) {
    const weightCents = weights.map(weight => Math.max(0, toCents(weight)));
    const totalWeight = weightCents.reduce((sum, weight) => sum + weight, 0);
    const totalCents = Math.max(0, toCents(totalAmount));
    if (totalWeight === 0) {
        if (totalCents === 0) return weightCents.map(() => 0);
        throw new OrderValidationError('Cannot allocate a non-zero ticket total across zero-value items.');
    }

    const shares = weightCents.map((weight, index) => {
        const exact = totalCents * weight / totalWeight;
        return { index, cents: Math.floor(exact), remainder: exact - Math.floor(exact) };
    });
    let remaining = totalCents - shares.reduce((sum, share) => sum + share.cents, 0);
    for (const share of [...shares].sort((a, b) => b.remainder - a.remainder || b.index - a.index)) {
        if (remaining === 0) break;
        share.cents += 1;
        remaining -= 1;
    }
    return shares.sort((a, b) => a.index - b.index).map(share => fromCents(share.cents));
}

function allocateSplitTotals(grossAmounts, discountAmount) {
    const grossCents = grossAmounts.map(amount => Math.max(0, toCents(amount)));
    const totalGrossCents = grossCents.reduce((sum, amount) => sum + amount, 0);
    const discountCents = Math.min(totalGrossCents, Math.max(0, toCents(discountAmount)));

    if (totalGrossCents === 0) {
        return grossCents.map(() => ({ grossAmount: 0, discountAmount: 0, netAmount: 0, totalAmount: 0 }));
    }

    const shares = grossCents.map((gross, index) => {
        const exact = discountCents * gross / totalGrossCents;
        const floor = Math.min(gross, Math.floor(exact));
        return { index, gross, discount: floor, remainder: exact - floor };
    });

    let unallocated = discountCents - shares.reduce((sum, share) => sum + share.discount, 0);
    const byRemainder = [...shares].sort((a, b) => b.remainder - a.remainder || b.index - a.index);

    while (unallocated > 0) {
        let distributed = false;
        for (const share of byRemainder) {
            if (unallocated === 0) break;
            if (share.discount < share.gross) {
                share.discount += 1;
                unallocated -= 1;
                distributed = true;
            }
        }
        if (!distributed) break;
    }

    return shares
        .sort((a, b) => a.index - b.index)
        .map(share => {
            const net = share.gross - share.discount;
            return {
                grossAmount: fromCents(share.gross),
                discountAmount: fromCents(share.discount),
                netAmount: fromCents(net),
                totalAmount: fromCents(net)
            };
        });
}

function copyableTicketFields(order) {
    return {
        userId: order.user_id,
        tableId: order.table_id ?? null,
        customerId: order.customer_id ?? null,
        diningOptionId: order.dining_option_id ?? null,
        branchId: order.branch_id ?? null,
        pax: order.pax || 1,
        posDeviceId: order.pos_device_id ?? null,
        discountId: order.discount_id ?? null,
        discountName: order.discount_name ?? null
    };
}

function isStaleTicketUpdate(existingUpdatedAt, expectedUpdatedAt) {
    if (!existingUpdatedAt) return false;
    if (!expectedUpdatedAt) return true;
    const existingMs = new Date(existingUpdatedAt).getTime();
    const expectedMs = new Date(expectedUpdatedAt).getTime();
    if (!Number.isFinite(existingMs) || !Number.isFinite(expectedMs)) {
        return String(existingUpdatedAt) !== String(expectedUpdatedAt);
    }
    return existingMs > expectedMs;
}

module.exports = {
    allocateAmountByWeights,
    allocateSplitTotals,
    copyableTicketFields,
    ticketGrossAmount,
    isStaleTicketUpdate
};
