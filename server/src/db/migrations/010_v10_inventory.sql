-- v10: Inventario personal de cartas (stock, venta, precio CLP, condición y arte preferido)
CREATE TABLE IF NOT EXISTS inventory_items (
  card_id INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
  owned_qty INTEGER NOT NULL DEFAULT 0 CHECK (owned_qty >= 0 AND owned_qty <= 999),
  for_sale_qty INTEGER NOT NULL DEFAULT 0 CHECK (for_sale_qty >= 0 AND for_sale_qty <= 999),
  unit_price_clp INTEGER CHECK (unit_price_clp IS NULL OR (unit_price_clp >= 0 AND unit_price_clp <= 10000000)),
  condition TEXT NOT NULL DEFAULT 'NM' CHECK (condition IN ('NM', 'LP', 'MP', 'HP')),
  note TEXT NOT NULL DEFAULT '',
  variant_id INTEGER REFERENCES card_variants(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_inventory_for_sale_le_owned CHECK (for_sale_qty <= owned_qty)
);

CREATE INDEX IF NOT EXISTS idx_inventory_items_for_sale
  ON inventory_items (for_sale_qty DESC, updated_at DESC)
  WHERE for_sale_qty > 0;
