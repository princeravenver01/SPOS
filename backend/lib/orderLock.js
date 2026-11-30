async function lockOrderForUpdate(connection, orderId) {
    const [[order]] = await connection.query(
        'SELECT * FROM orders WHERE id = ? FOR UPDATE',
        [orderId]
    );
    return order || null;
}

function shouldRestockOrder({ restockItems, isFullRefund }) {
    return restockItems !== false && isFullRefund;
}

module.exports = { lockOrderForUpdate, shouldRestockOrder };
