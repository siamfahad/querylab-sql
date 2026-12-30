import type { Database, SqlJsStatic } from 'sql.js'

export function createSample(SQL: SqlJsStatic): Database {
  const db = new SQL.Database()
  db.run(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE categories (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE
    );
    CREATE TABLE customers (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL,
      country TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      joined_at TEXT NOT NULL
    );
    CREATE TABLE products (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL,
      category_id INTEGER NOT NULL REFERENCES categories(id),
      price REAL NOT NULL CHECK(price >= 0), stock INTEGER NOT NULL CHECK(stock >= 0)
    );
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id),
      ordered_at TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('delivered','processing','shipped','cancelled'))
    );
    CREATE TABLE order_items (
      id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      quantity INTEGER NOT NULL CHECK(quantity > 0), unit_price REAL NOT NULL CHECK(unit_price >= 0)
    );
    CREATE INDEX idx_orders_customer ON orders(customer_id);
    CREATE INDEX idx_items_order ON order_items(order_id);
    CREATE INDEX idx_items_product ON order_items(product_id);
    CREATE VIEW order_totals AS
      SELECT o.id AS order_id, o.customer_id, o.ordered_at, o.status,
             ROUND(SUM(oi.quantity * oi.unit_price), 2) AS total
        FROM orders o JOIN order_items oi ON oi.order_id = o.id
       GROUP BY o.id;
  `)
  const categories = ['Electronics','Home','Apparel','Office','Outdoors']
  const names = ['Avery Brooks','Maya Chen','Noah Williams','Olivia Martin','Leo Patel','Amelia Garcia','Ezra Wilson','Sofia Laurent','Ethan Kim','Isla Brown','Milo Davis','Aria Singh','Finn Nguyen','Luna Moore','Jack Taylor','Zoe Thomas','Elliot Walker','Nina Hall','Oscar Young','Ivy Allen','Theo King','Mila Scott','Kai Green','Ella Adams']
  const cities = ['Toronto','Vancouver','Montreal','Calgary','Ottawa','Halifax','Edmonton','Winnipeg']
  const products: [string,number,number,number][] = [
    ['Wireless headphones',1,89.99,34],['USB-C hub',1,49.50,72],['Portable SSD 1TB',1,119.00,18],['Desk lamp',2,39.99,43],
    ['Ceramic mug',2,15.50,126],['Throw blanket',2,55.00,25],['Cotton hoodie',3,64.00,16],['Everyday sneakers',3,94.50,31],
    ['Canvas tote',3,18.00,83],['Mechanical keyboard',4,129.00,12],['Notebook set',4,24.00,64],['Monitor stand',4,68.00,39],
    ['Trail bottle',5,29.50,51],['Daypack',5,79.95,22],['Camping lantern',5,34.75,8],['Smart speaker',1,59.99,29],
    ['Plant pot',2,22.50,44],['Performance jacket',5,149.00,14]
  ]
  db.run('BEGIN')
  categories.forEach((name,i)=>db.run('INSERT INTO categories VALUES (?,?)',[i+1,name]))
  names.forEach((name,i)=>db.run('INSERT INTO customers VALUES (?,?,?,?,?,?)',[i+1,name,cities[i%cities.length]!, 'Canada',name.toLowerCase().replaceAll(' ','.')+'@example.test',`2025-${String(1+i%10).padStart(2,'0')}-${String(1+(i*7)%27).padStart(2,'0')}`]))
  products.forEach(([name,category,price,stock],i)=>db.run('INSERT INTO products VALUES (?,?,?,?,?)',[i+1,name,category,price,stock]))
  const statuses = ['delivered','delivered','delivered','shipped','processing','cancelled']
  let itemID = 1
  for(let i=1;i<=84;i++){
    const month=1+Math.floor((i-1)/7)
    const date=`2025-${String(month).padStart(2,'0')}-${String(2+((i*3)%26)).padStart(2,'0')}`
    db.run('INSERT INTO orders VALUES (?,?,?,?)',[i,1+((i*7+i%5)%names.length),date,statuses[(i*13)%statuses.length]!])
    for(let j=0;j<1+i%3;j++){
      const p=(i*11+j*5)%products.length
      db.run('INSERT INTO order_items VALUES (?,?,?,?,?)',[itemID++,i,p+1,1+((i+j)%4),products[p]![2]])
    }
  }
  db.run('COMMIT')
  return db
}

export const STARTER_QUERY = `-- Monthly revenue from completed orders
SELECT
  strftime('%Y-%m', ordered_at) AS month,
  COUNT(*) AS orders,
  ROUND(SUM(total), 2) AS revenue
FROM order_totals
WHERE status = 'delivered'
GROUP BY month
ORDER BY month;`

export const EXAMPLES = [
  {name:'Monthly revenue',tag:'AGGREGATION',description:'Calculate revenue and order volume by month',sql:STARTER_QUERY},
  {name:'Top customers',tag:'JOIN',description:'Combine orders and customers to rank lifetime spend',sql:`SELECT c.name, c.city,
  COUNT(o.order_id) AS orders,
  ROUND(SUM(o.total), 2) AS revenue
FROM customers c
JOIN order_totals o ON c.id = o.customer_id
WHERE o.status = 'delivered'
GROUP BY c.id
ORDER BY revenue DESC
LIMIT 10;`},
  {name:'Product performance',tag:'JOIN',description:'Aggregate units sold and gross revenue per product',sql:`SELECT p.name AS product,
  SUM(i.quantity) AS units_sold,
  ROUND(SUM(i.quantity * i.unit_price), 2) AS revenue
FROM products p
JOIN order_items i ON p.id = i.product_id
JOIN orders o ON i.order_id = o.id
WHERE o.status != 'cancelled'
GROUP BY p.id
ORDER BY revenue DESC;`},
  {name:'Running revenue',tag:'WINDOW',description:'Use a window function to calculate cumulative totals',sql:`WITH monthly AS (
  SELECT strftime('%Y-%m', ordered_at) AS month,
    ROUND(SUM(total), 2) AS revenue
  FROM order_totals
  WHERE status = 'delivered'
  GROUP BY month
)
SELECT month, revenue,
  ROUND(SUM(revenue) OVER (ORDER BY month), 2)
    AS cumulative_revenue
FROM monthly
ORDER BY month;`},
  {name:'Inventory by category',tag:'JOIN',description:'Calculate stock and inventory value',sql:`SELECT c.name AS category,
  COUNT(p.id) AS products,
  SUM(p.stock) AS units,
  ROUND(SUM(p.price * p.stock), 2) AS inventory_value
FROM categories c
JOIN products p ON p.category_id = c.id
GROUP BY c.id
ORDER BY inventory_value DESC;`},
  {name:'Pending fulfillment',tag:'FILTER',description:'Inspect processing and shipped orders',sql:`SELECT o.order_id, c.name AS customer,
  o.ordered_at, o.status, o.total
FROM order_totals o
JOIN customers c ON c.id = o.customer_id
WHERE o.status IN ('processing', 'shipped')
ORDER BY o.ordered_at DESC;`},
]
