whenever sqlerror exit failure rollback
set pagesize 60
set linesize 150

prompt === Ventas mensuales y variacion frente al mes anterior ===
with ventas as (
  select trunc(fecha, 'MM') as mes, sum(total) as total
  from jon_pedidos
  where estado = 'PAGADO'
  group by trunc(fecha, 'MM')
)
select mes, total, total - lag(total) over (order by mes) as diferencia
from ventas
order by mes;

prompt === Dos mejores clientes por mes y gasto acumulado ===
with ventas_cliente as (
  select trunc(fecha, 'MM') as mes, cliente_id, sum(total) as ventas
  from jon_pedidos
  where estado = 'PAGADO'
  group by trunc(fecha, 'MM'), cliente_id
), ranking as (
  select mes, cliente_id, ventas,
    dense_rank() over (partition by mes order by ventas desc) as puesto,
    sum(ventas) over (partition by cliente_id order by mes rows unbounded preceding) as acumulado
  from ventas_cliente
)
select r.mes, c.nombre, r.ventas, r.puesto, r.acumulado
from ranking r join jon_clientes c on c.cliente_id = r.cliente_id
where r.puesto <= 2
order by r.mes, r.puesto, c.cliente_id;

prompt === Clientes con pedidos sin pagar y sin pagos registrados ===
select c.cliente_id, c.nombre
from jon_clientes c
where exists (
  select 1 from jon_pedidos p where p.cliente_id = c.cliente_id and p.estado = 'BORRADOR'
) and not exists (
  select 1 from jon_pedidos p where p.cliente_id = c.cliente_id and p.estado = 'PAGADO'
);

prompt === Busqueda parametrizada ===
variable busqueda varchar2(120)
variable coincidencias refcursor
exec :busqueda := 'O''Connor'
exec :coincidencias := jon_buscar_cliente(:busqueda)
print coincidencias
