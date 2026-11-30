const test = require('node:test');
const assert = require('node:assert/strict');

const { buildCounterReceipt, buildKitchenTicket } = require('../services/printerService');

const customizedItem = {
    name: 'Latte',
    quantity: 1,
    price: 150,
    variant_name: 'Large',
    selected_modifiers: [
        { name: 'Oat Milk', price: 20 },
        { name: 'Extra Shot', price: 30 }
    ]
};

test('customer receipt includes the saved variant and modifier selections', () => {
    const receipt = buildCounterReceipt({
        items: [customizedItem],
        subtotal: 150,
        total_amount: 150
    });

    assert.match(receipt, /Variant: Large/);
    assert.match(receipt, /\+ Oat Milk \(₱20\.00\)/);
    assert.match(receipt, /\+ Extra Shot \(₱30\.00\)/);
});

test('kitchen ticket includes the saved variant and modifier selections', () => {
    const ticket = buildKitchenTicket({ items: [customizedItem] });

    assert.match(ticket, /Variant: Large/);
    assert.match(ticket, /\+ Oat Milk/);
    assert.match(ticket, /\+ Extra Shot/);
});

test('receipt customization can be read from the persisted JSON snapshot', () => {
    const receipt = buildCounterReceipt({
        items: [{
            name: 'Tea', quantity: 1, price: 80,
            customization: JSON.stringify({ variant_name: 'Iced', selected_modifiers: [{ name: 'Honey', price: 5 }] })
        }],
        subtotal: 80,
        total_amount: 80
    });

    assert.match(receipt, /Variant: Iced/);
    assert.match(receipt, /\+ Honey \(₱5\.00\)/);
});
