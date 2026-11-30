const net = require('net');
const fs = require('fs');
const path = require('path');

const HOST = '127.0.0.1'; // Listen on localhost for testing
const PORTS = [
    { port: 9100, name: "Virtual Counter (Receipt) Printer" },
    { port: 9101, name: "Virtual Kitchen (KOT) Printer" }
];

// Ensure logs directory exists
const logDir = path.join(__dirname, 'printer_logs');
if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir);
}

console.log('==============================================');
console.log('🖨️  Virtual ESC/POS Thermal Printer Emulator');
console.log('==============================================');
console.log(`Print jobs will be saved to: ${logDir}\n`);

let jobCounter = 1;

PORTS.forEach(({ port, name }) => {
    const server = net.createServer((socket) => {
        const clientAddress = `${socket.remoteAddress}:${socket.remotePort}`;
        console.log(`[+] [${name} :${port}] Connection received from ${clientAddress}`);
        
        let printData = Buffer.alloc(0);

        socket.on('data', (data) => {
            printData = Buffer.concat([printData, data]);
        });

        socket.on('end', () => {
            if (printData.length > 0) {
                const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
                const printerNameSafe = name.replace(/[^a-zA-Z]/g, '').toLowerCase();
                const filename = `${printerNameSafe}_job_${jobCounter}_${timestamp}.txt`;
                const filePath = path.join(logDir, filename);
                
                // Try to extract readable text (filtering out ESC/POS command bytes)
                let readableText = '';
                for (let i = 0; i < printData.length; i++) {
                    const byte = printData[i];
                    if ((byte >= 0x20 && byte <= 0x7E) || byte === 0x0A) {
                        readableText += String.fromCharCode(byte);
                    } else if (byte === 0x09) {
                        readableText += '    ';
                    }
                }
                
                fs.writeFileSync(filePath, readableText);
                
                console.log(`[✓] [${name}] Print job #${jobCounter} completed!`);
                console.log(`    Received: ${printData.length} bytes`);
                console.log(`    Saved as: ${filename}`);
                console.log(`    Preview:\n----------------------------------------\n${readableText.trim()}\n----------------------------------------\n`);
                
                jobCounter++;
            }
            console.log(`[-] [${name} :${port}] Connection closed by ${clientAddress}\n`);
        });

        socket.on('error', (err) => {
            console.error(`[!] [${name}] Error from ${clientAddress}:`, err.message);
        });
    });

    server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
            console.error(`[!] Error: Port ${port} is already in use.`);
        } else {
            console.error(`[!] Server error on port ${port}:`, err.message);
        }
    });

    server.listen(port, HOST, () => {
        console.log(`🟢 ${name} is listening on ${HOST}:${port}`);
    });
});

console.log('\nPress Ctrl+C to stop.\n');
