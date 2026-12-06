-- Categorias padrão (usuario_id nulo)
INSERT INTO categorias (nome, tipo, icone, cor, categoria_padrao)
VALUES
  ('Alimentação', 'despesa', 'utensils', '#EF4444', TRUE),
  ('Moradia', 'despesa', 'house', '#3B82F6', TRUE),
  ('Transporte', 'despesa', 'car', '#F59E0B', TRUE),
  ('Saúde', 'despesa', 'heart', '#EC4899', TRUE),
  ('Educação', 'despesa', 'book', '#8B5CF6', TRUE),
  ('Lazer', 'despesa', 'gamepad', '#14B8A6', TRUE),
  ('Salário', 'receita', 'wallet', '#10B981', TRUE),
  ('Investimentos', 'receita', 'trending-up', '#3B82F6', TRUE)
ON CONFLICT DO NOTHING;
