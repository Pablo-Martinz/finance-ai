BEGIN;

DO $$
DECLARE
    test_user UUID;
    checking_account UUID;
    savings_account UUID;
    expense_category UUID;
    expense_budget UUID;
    checking_balance NUMERIC(15, 2);
    savings_balance NUMERIC(15, 2);
    monthly_income NUMERIC(15, 2);
    monthly_expenses NUMERIC(15, 2);
    monthly_net NUMERIC(15, 2);
    category_expenses NUMERIC(15, 2);
    budget_spent NUMERIC(15, 2);
BEGIN
    INSERT INTO usuarios (nome, email, senha_hash)
    VALUES ('View Test', 'view-test-' || gen_random_uuid() || '@example.test', 'not-used')
    RETURNING id INTO test_user;

    INSERT INTO contas (usuario_id, nome, tipo, saldo_inicial)
    VALUES (test_user, 'Checking test', 'corrente', 1000)
    RETURNING id INTO checking_account;

    INSERT INTO contas (usuario_id, nome, tipo, saldo_inicial)
    VALUES (test_user, 'Savings test', 'poupanca', 100)
    RETURNING id INTO savings_account;

    INSERT INTO categorias (usuario_id, nome, tipo)
    VALUES (test_user, 'Test expenses', 'despesa')
    RETURNING id INTO expense_category;

    INSERT INTO orcamentos (usuario_id, categoria_id, valor_limite, mes, ano)
    VALUES (test_user, expense_category, 300, EXTRACT(MONTH FROM CURRENT_DATE), EXTRACT(YEAR FROM CURRENT_DATE))
    RETURNING id INTO expense_budget;

    INSERT INTO transacoes
        (usuario_id, conta_id, conta_destino_id, categoria_id, tipo, descricao, valor, data_transacao, status)
    VALUES
        (test_user, checking_account, NULL, expense_category, 'despesa', 'Paid expense', 100, CURRENT_DATE, 'pago'),
        (test_user, checking_account, NULL, expense_category, 'despesa', 'Invoice payment', 75, CURRENT_DATE, 'pago'),
        (test_user, savings_account, NULL, NULL, 'receita', 'Paid income', 50, CURRENT_DATE, 'pago'),
        (test_user, checking_account, savings_account, NULL, 'transferencia', 'Outgoing transfer', 200, CURRENT_DATE, 'pago'),
        (test_user, checking_account, NULL, expense_category, 'despesa', 'Cancelled expense', 500, CURRENT_DATE, 'cancelado');

    SELECT saldo_atual INTO checking_balance
    FROM vw_saldo_contas WHERE usuario_id = test_user AND conta_id = checking_account;
    SELECT saldo_atual INTO savings_balance
    FROM vw_saldo_contas WHERE usuario_id = test_user AND conta_id = savings_account;

    IF checking_balance <> 625 OR savings_balance <> 350 THEN
        RAISE EXCEPTION 'Unexpected account balances: checking %, savings %', checking_balance, savings_balance;
    END IF;

    SELECT total_receitas, total_despesas, saldo_periodo
    INTO monthly_income, monthly_expenses, monthly_net
    FROM vw_resumo_mensal
    WHERE usuario_id = test_user
      AND ano = EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER
      AND mes = EXTRACT(MONTH FROM CURRENT_DATE)::INTEGER;

    IF monthly_income <> 50 OR monthly_expenses <> 175 OR monthly_net <> -125 THEN
        RAISE EXCEPTION 'Unexpected monthly summary: income %, expenses %, net %',
            monthly_income, monthly_expenses, monthly_net;
    END IF;

    SELECT total_gasto INTO category_expenses
    FROM vw_gastos_categoria WHERE usuario_id = test_user AND categoria = 'Test expenses';
    SELECT valor_gasto INTO budget_spent
    FROM vw_progresso_orcamentos WHERE orcamento_id = expense_budget;

    IF category_expenses <> 175 OR budget_spent <> 175 THEN
        RAISE EXCEPTION 'Unexpected expense view values: category %, budget %',
            category_expenses, budget_spent;
    END IF;
END;
$$;

ROLLBACK;
