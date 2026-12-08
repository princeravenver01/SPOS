import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

test('POS InstallAppPrompt stacks benefits on <=390px viewports without horizontal overflow', () => {
    const src = fs.readFileSync(path.join(root, 'pos_frontend/src/components/InstallAppPrompt.jsx'), 'utf8');
    assert.match(src, /grid-cols-1\s+sm:grid-cols-2/, 'InstallAppPrompt benefits grid must stack to 1 column on narrow phones');
    assert.match(src, /max-w-full|w-full/, 'InstallAppPrompt modal must constrain width to viewport');
    assert.match(src, /overflow-y-auto/, 'InstallAppPrompt modal must allow vertical scrolling on small screens');
});

test('AdminLogin constrains width and padding for <=390px viewports', () => {
    const src = fs.readFileSync(path.join(root, 'frontend/src/components/AdminLogin.jsx'), 'utf8');
    assert.match(src, /overflow-x-hidden/, 'AdminLogin root must prevent horizontal overflow');
    assert.doesNotMatch(src, /w-screen/, 'AdminLogin must not use w-screen which can exceed viewport width');
});

test('Tickets LiveTablesView PIN screen avoids w-screen and uses phone-safe padding', () => {
    const src = fs.readFileSync(path.join(root, 'pos_frontend/src/components/LiveTablesView.jsx'), 'utf8');
    const start = src.indexOf('if (!authBranch) {');
    const pinSection = src.slice(start, start + 600);
    assert.doesNotMatch(pinSection, /w-screen/, 'LiveTablesView PIN screen must not use w-screen');
    assert.match(pinSection, /overflow-x-hidden/, 'LiveTablesView PIN screen must prevent horizontal overflow');
});
