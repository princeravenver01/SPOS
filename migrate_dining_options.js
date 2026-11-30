const pool = require('./backend/db');

async function migrate() {
    try {
        const [cols] = await pool.query("SHOW COLUMNS FROM dining_options LIKE 'branch_id'");
        if (cols.length === 0) {
            await pool.query('ALTER TABLE dining_options ADD COLUMN branch_id INT(11) NULL AFTER name');
            await pool.query('ALTER TABLE dining_options ADD INDEX idx_dining_options_branch (branch_id)');
            try {
                await pool.query('ALTER TABLE dining_options ADD CONSTRAINT fk_dining_options_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE');
            } catch (err) {
                console.log('FK add note:', err.message);
            }
            console.log('Added branch_id column to dining_options');
        } else {
            console.log('dining_options already has branch_id');
        }

        const [indexes] = await pool.query("SHOW INDEX FROM dining_options WHERE Key_name = 'name'");
        if (indexes.length > 0) {
            await pool.query('ALTER TABLE dining_options DROP INDEX name');
            console.log('Dropped global unique index on name in dining_options');
        }

        // If existing dining options have branch_id NULL, duplicate them for each branch or assign them
        const [branches] = await pool.query('SELECT id FROM branches');
        const [existing] = await pool.query('SELECT * FROM dining_options WHERE branch_id IS NULL');
        
        for (const item of existing) {
            for (const b of branches) {
                const [dup] = await pool.query('SELECT id FROM dining_options WHERE name = ? AND branch_id = ?', [item.name, b.id]);
                if (dup.length === 0) {
                    await pool.query('INSERT INTO dining_options (name, branch_id, is_active) VALUES (?, ?, ?)', [item.name, b.id, item.is_active]);
                }
            }
            // Delete global row
            await pool.query('DELETE FROM dining_options WHERE id = ?', [item.id]);
        }
        console.log('Migrated legacy global dining options to per-branch options');

        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}

migrate();
