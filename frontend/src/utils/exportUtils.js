/**
 * Utility functions for exporting reports and detail sheets to CSV/Excel and formatted Printable PDF.
 */

/**
 * Export rows to CSV / Excel-compatible file with UTF-8 BOM
 */
export function exportToCSV(filename, columns, rows) {
    if (!rows || rows.length === 0) {
        alert('No data available to export.');
        return;
    }

    const headers = columns.map(col => `"${String(col.label || '').replace(/"/g, '""')}"`);
    
    const csvRows = rows.map(row => {
        return columns.map(col => {
            let val;
            if (col.format && typeof col.format === 'function') {
                val = col.format(row[col.key], row);
            } else {
                val = row[col.key];
            }

            if (val === null || val === undefined) {
                return '""';
            }

            const strVal = String(val).replace(/"/g, '""');
            return `"${strVal}"`;
        }).join(',');
    });

    // UTF-8 BOM ensures Excel preserves formatting and symbols (like ₱)
    const csvContent = '\uFEFF' + [headers.join(','), ...csvRows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

/**
 * Trigger clean, formatted PDF generation via the browser print dialog
 * Opens an isolated print preview with dedicated styling, headers, and totals.
 */
export function printReportPDF({ title, subtitle, metadata = [], columns = [], rows = [], totals = null }) {
    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) {
        alert('Please allow popups to download/print the PDF report.');
        return;
    }

    const metadataHtml = metadata.map(m => `
        <div style="display:flex; justify-content:space-between; margin-bottom: 4px; font-size: 13px;">
            <strong style="color: #4b5563;">${m.label}:</strong>
            <span style="color: #111827; font-weight: 600;">${m.value}</span>
        </div>
    `).join('');

    const headersHtml = columns.map(col => `
        <th style="padding: 10px 12px; background: #f3f4f6; color: #374151; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 2px solid #e5e7eb; text-align: ${col.align || 'left'};">
            ${col.label}
        </th>
    `).join('');

    const rowsHtml = rows.map((row, idx) => `
        <tr style="background: ${idx % 2 === 0 ? '#ffffff' : '#f9fafb'}; border-bottom: 1px solid #e5e7eb;">
            ${columns.map(col => {
                let val;
                if (col.format && typeof col.format === 'function') {
                    val = col.format(row[col.key], row);
                } else {
                    val = row[col.key];
                }
                if (val === null || val === undefined) val = '-';
                return `
                    <td style="padding: 10px 12px; font-size: 13px; color: #1f2937; text-align: ${col.align || 'left'};">
                        ${val}
                    </td>
                `;
            }).join('')}
        </tr>
    `).join('');

    let totalsHtml = '';
    if (totals && totals.length > 0) {
        totalsHtml = `
            <div style="margin-top: 24px; border-top: 2px solid #e5e7eb; padding-top: 16px; display: flex; justify-content: flex-end;">
                <div style="width: 320px;">
                    ${totals.map(t => `
                        <div style="display: flex; justify-content: space-between; margin-bottom: 6px; font-size: 14px; ${t.isBold ? 'font-weight: 800; font-size: 16px; color: #b45309; border-top: 1px solid #e5e7eb; padding-top: 6px;' : 'color: #4b5563;'}">
                            <span>${t.label}</span>
                            <span>${t.value}</span>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8" />
            <title>${title}</title>
            <style>
                @page { size: auto; margin: 15mm; }
                body {
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                    color: #111827;
                    margin: 0;
                    padding: 24px;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }
                @media print {
                    .no-print { display: none !important; }
                    body { padding: 0; }
                }
                .btn {
                    padding: 8px 16px;
                    background: #f59e0b;
                    color: #000;
                    font-weight: bold;
                    border: none;
                    border-radius: 8px;
                    cursor: pointer;
                    margin-bottom: 20px;
                }
            </style>
        </head>
        <body>
            <div class="no-print" style="margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e5e7eb; padding-bottom: 12px;">
                <span style="font-size: 14px; color: #6b7280;">Print Preview: Choose <strong>Save as PDF</strong> in your printer destination to download.</span>
                <button class="btn" onclick="window.print()">Print / Save as PDF</button>
            </div>

            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px;">
                <div>
                    <h1 style="margin: 0 0 4px 0; font-size: 24px; font-weight: 800; color: #111827; text-transform: uppercase; letter-spacing: 0.05em;">
                        ${title}
                    </h1>
                    <p style="margin: 0; font-size: 13px; color: #6b7280;">${subtitle || 'Silingan Gastro POS Official Report'}</p>
                </div>
                <div style="text-align: right; font-size: 11px; color: #9ca3af;">
                    Generated on ${new Date().toLocaleString()}
                </div>
            </div>

            ${metadata.length > 0 ? `
                <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px 18px; margin-bottom: 24px; max-width: 450px;">
                    ${metadataHtml}
                </div>
            ` : ''}

            <table style="width: 100%; border-collapse: collapse; text-align: left;">
                <thead>
                    <tr>${headersHtml}</tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>

            ${totalsHtml}

            <div style="margin-top: 40px; border-top: 1px solid #e5e7eb; padding-top: 12px; font-size: 11px; color: #9ca3af; text-align: center;">
                Silingan Gastro POS System • Local Server Generated Report
            </div>

            <script>
                window.onload = function() {
                    setTimeout(function() {
                        window.print();
                    }, 400);
                };
            </script>
        </body>
        </html>
    `;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
}
