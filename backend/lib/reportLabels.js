function discountNameSql(orderAlias = 'o', discountAlias = 'd') {
    return `COALESCE(NULLIF(TRIM(${orderAlias}.discount_name), ''), NULLIF(TRIM(${discountAlias}.name), ''), 'Manual Discount')`;
}

function paymentMethodSql(paymentAlias = 'p') {
    return `COALESCE(NULLIF(TRIM(${paymentAlias}.payment_method), ''), 'Unknown')`;
}

module.exports = { discountNameSql, paymentMethodSql };
