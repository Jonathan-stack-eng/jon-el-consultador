whenever sqlerror exit failure rollback
set linesize 150

prompt === Tablas, columnas y restricciones del laboratorio ===
select table_name, column_name, data_type, nullable
from user_tab_columns
where table_name in ('JON_CLIENTES', 'JON_PEDIDOS', 'JON_AUDITORIA')
order by table_name, column_id;

select table_name, constraint_name, constraint_type, status, validated
from user_constraints
where table_name in ('JON_CLIENTES', 'JON_PEDIDOS', 'JON_AUDITORIA')
order by table_name, constraint_name;

prompt === Plan para buscar pedidos por cliente y fecha ===
explain plan set statement_id = 'JON_CLIENTE_FECHA' for
select pedido_id, total
from jon_pedidos
where cliente_id = 1 and fecha >= date '2026-01-01'
  and fecha < date '2027-01-01';

select plan_table_output
from table(dbms_xplan.display(null, 'JON_CLIENTE_FECHA', 'BASIC +PREDICATE'));
rollback;
