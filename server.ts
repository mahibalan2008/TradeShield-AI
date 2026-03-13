import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import Database from 'better-sqlite3';

const db = new Database('trade_fraud.db');

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT,
    date TEXT,
    customer TEXT,
    product TEXT,
    amount REAL,
    unitPrice REAL,
    marketPrice REAL,
    quantity INTEGER,
    origin TEXT,
    destination TEXT,
    route TEXT,
    routeStops TEXT,
    counterparty TEXT,
    shippingDocId TEXT,
    invoiceId TEXT,
    riskScore INTEGER,
    anomalyTags TEXT,
    explanations TEXT,
    fraudType TEXT,
    status TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

// Seed initial data if empty
const count = db.prepare('SELECT COUNT(*) as count FROM transactions').get() as { count: number };
if (count.count === 0) {
  const insert = db.prepare(`
    INSERT INTO transactions (id, date, customer, product, amount, unitPrice, marketPrice, quantity, origin, destination, route, routeStops, counterparty, shippingDocId, invoiceId, riskScore, anomalyTags, explanations, fraudType, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const mockData = [
    ['TRX-001', '2024-03-10', 'Global Exports Ltd', 'Industrial Steel', 500000, 500, 500, 1000, 'India', 'UAE', 'Direct Sea', '[]', 'Desert Trading Co', 'DOC-101', 'INV-201', 12, '[]', '["• No suspicious patterns identified", "• Transaction values within market range"]', 'Normal', 'Safe'],
    ['TRX-002', '2024-03-11', 'TechFlow Solutions', 'Microchips', 1200000, 1200, 1000, 1000, 'Taiwan', 'USA', 'Air Freight', '[]', 'Silicon Valley Imports', 'DOC-102', 'INV-202', 85, '["Over-invoicing", "Abnormal Route"]', '["• Transaction price is 20% higher than market price", "• Route complexity is high"]', 'Over-Invoicing', 'Flagged'],
    ['TRX-003', '2024-03-12', 'AgriCorp International', 'Wheat', 250000, 25, 30, 10000, 'Russia', 'Egypt', 'Black Sea Route', '[]', 'Nile Grains', 'DOC-103', 'INV-203', 45, '["Under-invoicing"]', '["• Transaction price is significantly lower than market price", "• Possible tax evasion or illegal fund transfer"]', 'Under-Invoicing', 'Pending'],
    ['TRX-004', '2024-03-13', 'Oceanic Logistics', 'Crude Oil', 5000000, 80, 80, 62500, 'Norway', 'Germany', 'North Sea Pipeline', '[]', 'EuroEnergy GmbH', 'DOC-104', 'INV-204', 5, '[]', '["• No suspicious patterns identified"]', 'Normal', 'Safe'],
    ['TRX-005', '2024-03-14', 'Phantom Trading', 'Luxury Watches', 800000, 8000, 5000, 100, 'Switzerland', 'Cayman Islands', 'Complex Multi-stop', '["UAE", "Turkey"]', 'Shell Corp X', 'DOC-105', 'INV-205', 98, '["TBML Indicators", "Tax Haven Destination", "Abnormal Route"]', '["• Missing shipping documentation", "• Suspicious international trade route", "• Possible fake invoice", "• Route includes unnecessary intermediate countries"]', 'TBML', 'Flagged'],
    ['TRX-006', '2024-03-15', 'Phantom Trading', 'Copper', 450000, 4500, 3000, 100, 'UAE', 'Turkey', 'Direct', '[]', 'Shell Corp X', 'DOC-106', 'INV-206', 82, '["Repeated Suspicious Trade", "Price Manipulation"]', '["• Repeated trade with same counterparty", "• Significant price deviation from market"]', 'Over-Invoicing', 'Flagged'],
    ['TRX-007', '2024-03-16', 'Phantom Trading', 'Copper', 420000, 4200, 3000, 100, 'UAE', 'Turkey', 'Direct', '[]', 'Shell Corp Y', 'DOC-107', 'INV-207', 78, '["Network Indicator", "Price Manipulation"]', '["• Company involved in multiple high-risk trades", "• Suspicious pricing pattern"]', 'Over-Invoicing', 'Flagged']
  ];

  for (const row of mockData) {
    insert.run(...row);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // API Routes
  app.get('/api/transactions', (req, res) => {
    const rows = db.prepare('SELECT * FROM transactions ORDER BY timestamp DESC').all();
    const parsedRows = rows.map((row: any) => ({
      ...row,
      anomalyTags: JSON.parse(row.anomalyTags || '[]'),
      explanations: JSON.parse(row.explanations || '[]'),
      routeStops: JSON.parse(row.routeStops || '[]')
    }));
    res.json(parsedRows);
  });

  app.post('/api/transactions', (req, res) => {
    const tx = req.body;
    
    // Check for Duplicate Transaction
    const duplicate = db.prepare('SELECT * FROM transactions WHERE id = ? AND product = ?').get(tx.id, tx.product);
    if (duplicate) {
      tx.fraudType = 'Duplicate';
      tx.riskScore = 100;
      if (!tx.anomalyTags.includes('⚠️ Duplicate Transaction Detected')) {
        tx.anomalyTags.push('⚠️ Duplicate Transaction Detected');
      }
      tx.explanations = [
        '• Same transaction ID already exists in the database',
        '• Possible duplicate invoicing attempt'
      ];
      tx.status = 'Flagged';
    }

    const insert = db.prepare(`
      INSERT INTO transactions (id, date, customer, product, amount, unitPrice, marketPrice, quantity, origin, destination, route, routeStops, counterparty, shippingDocId, invoiceId, riskScore, anomalyTags, explanations, fraudType, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insert.run(
      tx.id,
      tx.date,
      tx.customer,
      tx.product,
      tx.amount,
      tx.unitPrice,
      tx.marketPrice,
      tx.quantity,
      tx.origin,
      tx.destination,
      tx.route,
      JSON.stringify(tx.routeStops || []),
      tx.counterparty,
      tx.shippingDocId,
      tx.invoiceId,
      tx.riskScore,
      JSON.stringify(tx.anomalyTags || []),
      JSON.stringify(tx.explanations || []),
      tx.fraudType,
      tx.status
    );
    res.json({ status: 'success', isDuplicate: !!duplicate });
  });

  app.post('/api/transactions/decision', (req, res) => {
    const { id, status } = req.body;
    const update = db.prepare('UPDATE transactions SET status = ? WHERE id = ?');
    const result = update.run(status, id);
    if (result.changes > 0) {
      res.json({ status: 'success' });
    } else {
      res.status(404).json({ error: 'Transaction not found' });
    }
  });

  app.delete('/api/transactions', (req, res) => {
    db.prepare('DELETE FROM transactions').run();
    res.json({ status: 'success' });
  });

  app.get('/api/network', (req, res) => {
    const transactions = db.prepare('SELECT * FROM transactions').all() as any[];
    
    const nodesMap = new Map<string, any>();
    const links: any[] = [];
    
    transactions.forEach(tx => {
      const customer = tx.customer;
      const counterparty = tx.counterparty;
      const isSuspicious = tx.riskScore > 70;
      
      // Update nodes
      [customer, counterparty].forEach(name => {
        if (!nodesMap.has(name)) {
          nodesMap.set(name, {
            id: name,
            name: name,
            type: 'company',
            isSuspicious: false,
            transactionCount: 0,
            totalVolume: 0
          });
        }
        const node = nodesMap.get(name);
        node.transactionCount++;
        node.totalVolume += tx.amount;
        if (isSuspicious) node.isSuspicious = true;
      });
      
      // Add link
      links.push({
        source: customer,
        target: counterparty,
        value: tx.amount,
        isSuspicious: isSuspicious,
        product: tx.product
      });
    });
    
    res.json({
      nodes: Array.from(nodesMap.values()),
      links: links
    });
  });

  // Vite Integration
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(3000, '0.0.0.0', () => {
    console.log('Server running on http://localhost:3000');
  });
}

startServer();
