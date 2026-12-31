const express = require('express');
const http = require('http');
const path = require('path');
const Database = require('better-sqlite3');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = Number(process.env.PORT || 3000);
const db = new Database(process.env.DB_FILE || path.join(__dirname, 'data.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS products (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 category TEXT NOT NULL DEFAULT 'Outros',
 price_cents INTEGER NOT NULL CHECK(price_cents >= 0),
 active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS tabs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 label TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 closed_at TEXT,
 payment_method TEXT
);
CREATE TABLE IF NOT EXISTS tab_items (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 tab_id INTEGER NOT NULL REFERENCES tabs(id),
 product_id INTEGER REFERENCES products(id),
 product_name TEXT NOT NULL,
 unit_price_cents INTEGER NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity > 0),
 note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

const count = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
if (!count) {
 const insert = db.prepare('INSERT INTO products(name, category, price_cents) VALUES (?, ?, ?)');
 const seed = db.transaction(() => {
  [['Cerveja lata','Bebidas',600],['Cerveja long neck','Bebidas',800],['Refrigerante lata','Bebidas',600],['Água mineral','Bebidas',400],['Batata frita','Porções',2200],['Calabresa acebolada','Porções',2800]].forEach(p => insert.run(...p));
 });
 seed();
}

app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));
const money = n => Number.isInteger(n) && n >= 0;
const fail = (res, status, message) => res.status(status).json({ error: message });

function snapshot() {
 const products = db.prepare('SELECT id,name,category,price_cents AS priceCents FROM products WHERE active=1 ORDER BY category,name').all();
 const tabs = db.prepare(`SELECT t.id,t.label,t.status,t.created_at AS createdAt,t.closed_at AS closedAt,t.payment_method AS paymentMethod,
 COALESCE(SUM(i.unit_price_cents*i.quantity),0) AS totalCents
 FROM tabs t LEFT JOIN tab_items i ON i.tab_id=t.id GROUP BY t.id ORDER BY t.status, t.id DESC`).all();
 const items = db.prepare('SELECT id,tab_id AS tabId,product_name AS productName,unit_price_cents AS unitPriceCents,quantity,note FROM tab_items ORDER BY id').all();
 return { products, tabs: tabs.map(t => ({...t, items: items.filter(i => i.tabId === t.id)})) };
}
function publish() { io.emit('state', snapshot()); }

app.get('/api/state', (_req,res) => res.json(snapshot()));
app.post('/api/products', (req,res) => {
 const {name,category='Outros',priceCents} = req.body || {};
 if (typeof name !== 'string' || !name.trim() || name.length > 80 || typeof category !== 'string' || category.length > 40 || !money(priceCents)) return fail(res,400,'Informe nome, categoria e preço válido em centavos.');
 const result = db.prepare('INSERT INTO products(name,category,price_cents) VALUES (?,?,?)').run(name.trim(),category.trim() || 'Outros',priceCents);
 publish(); res.status(201).json({id:Number(result.lastInsertRowid)});
});
app.post('/api/tabs', (req,res) => {
 const label = String(req.body?.label || '').trim();
 if (!label || label.length > 40) return fail(res,400,'Informe um número ou identificação de comanda.');
 const result = db.prepare('INSERT INTO tabs(label) VALUES (?)').run(label);
 publish(); res.status(201).json({id:Number(result.lastInsertRowid)});
});
app.post('/api/tabs/:id/items', (req,res) => {
 const tabId = Number(req.params.id), productId = Number(req.body?.productId), quantity = Number(req.body?.quantity || 1), note = String(req.body?.note || '').slice(0,160);
 const tab = db.prepare("SELECT id FROM tabs WHERE id=? AND status='open'").get(tabId);
 const product = db.prepare('SELECT id,name,price_cents FROM products WHERE id=? AND active=1').get(productId);
 if (!tab) return fail(res,404,'Comanda não encontrada ou já fechada.');
 if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return fail(res,400,'Produto ou quantidade inválidos.');
 db.prepare('INSERT INTO tab_items(tab_id,product_id,product_name,unit_price_cents,quantity,note) VALUES (?,?,?,?,?,?)').run(tabId,product.id,product.name,product.price_cents,quantity,note);
 publish(); res.status(201).json({ok:true});
});
app.patch('/api/items/:id', (req,res) => {
 const id=Number(req.params.id), quantity=Number(req.body?.quantity);
 const item=db.prepare('SELECT i.id,t.status FROM tab_items i JOIN tabs t ON t.id=i.tab_id WHERE i.id=?').get(id);
 if (!item || item.status !== 'open') return fail(res,404,'Item não encontrado em comanda aberta.');
 if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return fail(res,400,'Quantidade inválida.');
 db.prepare('UPDATE tab_items SET quantity=? WHERE id=?').run(quantity,id); publish(); res.json({ok:true});
});
app.delete('/api/items/:id', (req,res) => {
 const id=Number(req.params.id);
 const item=db.prepare("SELECT i.id FROM tab_items i JOIN tabs t ON t.id=i.tab_id WHERE i.id=? AND t.status='open'").get(id);
 if (!item) return fail(res,404,'Item não encontrado em comanda aberta.');
 db.prepare('DELETE FROM tab_items WHERE id=?').run(id); publish(); res.json({ok:true});
});
app.post('/api/tabs/:id/close', (req,res) => {
 const id=Number(req.params.id), method=String(req.body?.paymentMethod || 'Não informado');
 if (!['Pix','Dinheiro','Cartão','Não informado'].includes(method)) return fail(res,400,'Forma de pagamento inválida.');
 const result=db.prepare("UPDATE tabs SET status='closed',closed_at=CURRENT_TIMESTAMP,payment_method=? WHERE id=? AND status='open'").run(method,id);
 if (!result.changes) return fail(res,404,'Comanda não encontrada ou já fechada.');
 publish(); res.json({ok:true});
});
app.post('/api/tabs/:id/reopen', (req,res) => {
 const result=db.prepare("UPDATE tabs SET status='open',closed_at=NULL,payment_method=NULL WHERE id=? AND status='closed'").run(Number(req.params.id));
 if (!result.changes) return fail(res,404,'Comanda fechada não encontrada.');
 publish(); res.json({ok:true});
});
io.on('connection', socket => socket.emit('state', snapshot()));
server.listen(PORT, '0.0.0.0', () => console.log(`ComandaFácil Lite disponível na porta ${PORT}`));
