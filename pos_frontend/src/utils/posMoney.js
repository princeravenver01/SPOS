const toCents = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.round((number + Number.EPSILON) * 100) : 0;
};

const fromCents = (value) => value / 100;

export function calculatePosMoney({ subtotal = 0, discount = null, taxes = [] }) {
    const subtotalCents = Math.max(0, toCents(subtotal));
    const discountType = discount?.discount_type ?? discount?.type;
    let requestedDiscountCents = 0;

    if (discount) {
        if (discountType === 'percentage') {
            const percentage = Math.max(0, Number(discount.value) || 0);
            requestedDiscountCents = Math.round(subtotalCents * percentage / 100);
        } else {
            requestedDiscountCents = Math.max(0, toCents(discount.value));
        }
    }

    const discountCents = Math.min(subtotalCents, requestedDiscountCents);
    const discountedSubtotalCents = subtotalCents - discountCents;
    let addedTaxCents = 0;
    let includedTaxCents = 0;

    for (const tax of Array.isArray(taxes) ? taxes : []) {
        const calculationType = tax.calculation_type ?? tax.calculationType;
        const rateType = tax.rate_type ?? tax.rateType ?? '%';
        const rate = Math.max(0, Number(tax.rate) || 0);
        let taxCents = 0;

        if (rateType === '%') {
            if (calculationType === 'included') {
                taxCents = Math.round(discountedSubtotalCents - (discountedSubtotalCents / (1 + rate / 100)));
            } else if (calculationType === 'added') {
                taxCents = Math.round(discountedSubtotalCents * rate / 100);
            }
        } else if (calculationType === 'included') {
            taxCents = Math.min(discountedSubtotalCents, toCents(rate));
        } else if (calculationType === 'added') {
            taxCents = toCents(rate);
        }

        if (calculationType === 'included') includedTaxCents += taxCents;
        if (calculationType === 'added') addedTaxCents += taxCents;
    }

    return {
        subtotal: fromCents(subtotalCents),
        discountAmount: fromCents(discountCents),
        discountedSubtotal: fromCents(discountedSubtotalCents),
        addedTax: fromCents(addedTaxCents),
        includedTax: fromCents(includedTaxCents),
        displayTax: fromCents(addedTaxCents + includedTaxCents),
        total: fromCents(discountedSubtotalCents + addedTaxCents)
    };
}

export function paymentsMatchTotal(payments, total) {
    const paymentCents = (Array.isArray(payments) ? payments : []).reduce(
        (sum, payment) => sum + toCents(payment?.amount),
        0
    );
    return paymentCents === toCents(total);
}

export function paymentMethodValue(paymentType) {
    if (paymentType?.type === 'cash') return 'cash';
    return String(paymentType?.name || paymentType?.type || 'Online Payment').trim() || 'Online Payment';
}

export function allocateTicketDiscounts(grossAmounts, discountAmount) {
    const grossCents = (Array.isArray(grossAmounts) ? grossAmounts : []).map(value => Math.max(0, toCents(value)));
    const totalGross = grossCents.reduce((sum, value) => sum + value, 0);
    const discount = Math.min(totalGross, Math.max(0, toCents(discountAmount)));
    if (totalGross === 0) return grossCents.map(() => 0);

    const shares = grossCents.map((gross, index) => {
        const exact = discount * gross / totalGross;
        return { index, gross, cents: Math.min(gross, Math.floor(exact)), remainder: exact - Math.floor(exact) };
    });
    let remaining = discount - shares.reduce((sum, share) => sum + share.cents, 0);
    for (const share of [...shares].sort((a, b) => b.remainder - a.remainder || b.index - a.index)) {
        if (remaining === 0) break;
        if (share.cents < share.gross) {
            share.cents += 1;
            remaining -= 1;
        }
    }
    return shares.sort((a, b) => a.index - b.index).map(share => fromCents(share.cents));
}

export function validateCartStock(cartItems = [], products = []) {
    const productMap = new Map(products.map(p => [Number(p.id), p]));
    const errors = [];
    for (const item of cartItems) {
        const prod = productMap.get(Number(item.product_id || item.id));
        if (!prod || !prod.track_stock) continue;
        const variants = Array.isArray(prod.generatedVariants) ? prod.generatedVariants : [];
        const selectedVariant = item.variant_id == null
            ? null
            : variants.find((variant) => Number(variant.id) === Number(item.variant_id));
        const available = Number(
            selectedVariant?.stock ?? selectedVariant?.in_stock ??
            prod.in_stock ?? prod.stock ?? prod.quantity ?? 0
        );
        const requested = Number(item.quantity || 0);
        if (requested > available) {
            errors.push({
                id: prod.id,
                name: prod.name || item.name,
                requested,
                available
            });
        }
    }
    return errors;
}

export function hydrateSavedDiscount(ticket) {
    if (!ticket || Number(ticket.discount_amount || 0) <= 0) return null;
    const savedType = ticket.discount_type || 'amount';
    return {
        id: ticket.discount_id,
        name: ticket.discount_name || 'Saved discount',
        type: savedType,
        discount_type: savedType,
        value: savedType === 'percentage'
            ? Number(ticket.discount_value || 0)
            : Number(ticket.discount_amount || 0),
    };
}
