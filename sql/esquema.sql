create table jon_clientes (
  cliente_id number(8) primary key,
  nombre varchar2(120 char) not null,
  correo varchar2(254 char) not null unique
);

create table jon_pedidos (
  pedido_id number(8) primary key,
  cliente_id number(8) not null references jon_clientes(cliente_id),
  fecha date not null,
  total number(12,2) not null check (total > 0),
  estado varchar2(12) not null check (estado in ('BORRADOR', 'PAGADO', 'CANCELADO'))
);

create index jon_pedidos_cliente_fecha on jon_pedidos(cliente_id, fecha);

create table jon_auditoria (
  evento_id number generated always as identity primary key,
  pedido_id number(8) not null,
  accion varchar2(6) not null check (accion in ('UPDATE', 'DELETE')),
  estado_anterior varchar2(12) not null,
  estado_nuevo varchar2(12),
  total_anterior number(12,2) not null,
  total_nuevo number(12,2),
  actor varchar2(128) not null,
  ocurrido_en timestamp with time zone default systimestamp not null
);

create or replace trigger jon_auditar_pedido
after update or delete on jon_pedidos
for each row
declare
  v_accion jon_auditoria.accion%type;
begin
  if deleting then
    v_accion := 'DELETE';
  else
    v_accion := 'UPDATE';
  end if;

  insert into jon_auditoria (
    pedido_id, accion, estado_anterior, estado_nuevo,
    total_anterior, total_nuevo, actor
  ) values (
    :old.pedido_id, v_accion, :old.estado, :new.estado,
    :old.total, :new.total, sys_context('USERENV', 'SESSION_USER')
  );
end;
/

create view jon_pedidos_publicos as
select p.pedido_id, c.nombre, p.fecha, p.total, p.estado
from jon_pedidos p join jon_clientes c on c.cliente_id = p.cliente_id
with read only;

create or replace function jon_buscar_cliente(p_texto in varchar2)
return sys_refcursor authid definer
is
  v_resultado sys_refcursor;
begin
  if trim(p_texto) is null or length(p_texto) > 120 then
    raise_application_error(-20002, 'La busqueda requiere entre 1 y 120 caracteres.');
  end if;

  open v_resultado for
    select cliente_id, nombre
    from jon_clientes
    where instr(lower(nombre), lower(trim(p_texto))) > 0
    order by nombre, cliente_id
    fetch first 50 rows only;

  return v_resultado;
end;
/

create or replace procedure jon_eliminar_borrador(p_pedido_id in number)
authid definer
is
begin
  if p_pedido_id is null or p_pedido_id < 1 or p_pedido_id <> trunc(p_pedido_id) then
    raise_application_error(-20003, 'Identificador invalido.');
  end if;

  delete from jon_pedidos
  where pedido_id = p_pedido_id and estado = 'BORRADOR';

  if sql%rowcount = 0 then
    raise_application_error(-20004, 'El pedido no existe o no es un borrador.');
  end if;
end;
/

declare
  v_invalidos number;
begin
  select count(*) into v_invalidos from user_objects
  where object_name in ('JON_AUDITAR_PEDIDO', 'JON_BUSCAR_CLIENTE', 'JON_ELIMINAR_BORRADOR')
    and status <> 'VALID';
  if v_invalidos > 0 then
    raise_application_error(-20005, 'Consulta USER_ERRORS para ver los errores de compilacion.');
  end if;
end;
/
