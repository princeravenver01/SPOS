class OrderValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'OrderValidationError';
    }
}

const toCents = (value) => {
    if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
        throw new OrderValidationError('Order contains an invalid money amount.');
    }
    const number = Number(value);
    if (!Number.isFinite(number)) {
        throw new OrderValidationError('Order contains an invalid money amount.');
    }
    return Math.round((number + Number.EPSILON) * 100);
};

const fromCents = (value) => value / 100;

function itemSubtotalCents(items = []) {
    return items.reduce((sum, item) => {
        const price = item.price_at_time ?? item.price ?? 0;
        const quantity = Number(item.quantity ?? 0);
        if (!Number.isFinite(quantity) || quantity < 0) {
            throw new OrderValidationError('Order contains an invalid item quantity.');
        }
        return sum + Math.round(toCents(price) * quantity);
    }, 0);
}

function normalizeOrderMoney({ items = [], totalAmount, discountAmount = 0 }) {
    const subtotalCents = itemSubtotalCents(items);
    const totalCents = toCents(totalAmount);
    const discountCents = toCents(discountAmount);

    if (totalCents < 0) {
        throw new OrderValidationError('Order total cannot be negative.');
    }
    if (discountCents < 0) {
        throw new OrderValidationError('Order discount cannot be negative.');
    }
    if (items.length > 0 && discountCents > subtotalCents) {
        throw new OrderValidationError('Order discount cannot be greater than the item subtotal.');
    }
    if (items.length > 0 && totalCents + discountCents < subtotalCents) {
        throw new OrderValidationError('Order total and discount cannot be below the item subtotal.');
    }

    const authoritativeTotalCents = items.length > 0 ? subtotalCents - discountCents : totalCents;

    return {
        subtotal: fromCents(subtotalCents),
        discountAmount: fromCents(discountCents),
        grossAmount: fromCents(items.length > 0 ? subtotalCents : totalCents + discountCents),
        netAmount: fromCents(authoritativeTotalCents),
        totalAmount: fromCents(authoritativeTotalCents)
    };
}

function validatePayments(payments, totalAmount) {
    const totalCents = toCents(totalAmount);
    if (!Array.isArray(payments)) {
        throw new OrderValidationError('Payments must be provided as an array.');
    }
    const list = payments;

    if (list.length === 0) {
        if (totalCents === 0) return [];
        throw new OrderValidationError('Payments must add up exactly to the order total.');
    }

    let paymentCents = 0;
    const normalized = list.map(payment => {
        const method = String(payment?.method ?? '').trim();
        if (!method) {
            throw new OrderValidationError('Every payment must have a payment method.');
        }
        const amountCents = toCents(payment?.amount);
        if (amountCents < 0) {
            throw new OrderValidationError('Payment amounts cannot be negative.');
        }
        paymentCents += amountCents;
        return { method, amount: fromCents(amountCents) };
    });

    if (paymentCents !== totalCents) {
        throw new OrderValidationError('Payments must add up exactly to the order total.');
    }

    return normalized;
}

function recalculatePercentageDiscount(grossAmount, discount) {
    if (!discount || discount.type !== 'percentage') return null;
    const grossCents = toCents(grossAmount);
    const pct = Number(discount.value || 0);
    if (!Number.isFinite(pct) || pct <= 0 || grossCents <= 0) return 0;
    const discountCents = Math.min(grossCents, Math.round((grossCents * pct) / 100));
    return fromCents(discountCents);
}

module.exports = {
    OrderValidationError,
    normalizeOrderMoney,
    validatePayments,
    recalculatePercentageDiscount,
    toCents,
    fromCents
};
