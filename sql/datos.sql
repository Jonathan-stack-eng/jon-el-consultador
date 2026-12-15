insert into jon_clientes values (1, 'Ana Mendoza', 'ana@example.invalid');
insert into jon_clientes values (2, 'Luis Rios', 'luis@example.invalid');
insert into jon_clientes values (3, 'Marta O''Connor', 'marta@example.invalid');

insert into jon_pedidos values (101, 1, date '2026-01-10', 120, 'PAGADO');
insert into jon_pedidos values (102, 1, date '2026-02-12', 180, 'PAGADO');
insert into jon_pedidos values (103, 2, date '2026-02-15', 90, 'PAGADO');
insert into jon_pedidos values (104, 2, date '2026-03-01', 40, 'BORRADOR');
insert into jon_pedidos values (105, 3, date '2026-03-02', 250, 'PAGADO');
insert into jon_pedidos values (106, 3, date '2026-02-03', 75, 'CANCELADO');
commit;
