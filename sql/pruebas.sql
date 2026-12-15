whenever oserror exit failure rollback
whenever sqlerror exit failure rollback
set serveroutput on

declare
  v_resultado sys_refcursor;
  v_id number;
  v_nombre varchar2(120 char);
  v_filas number;

  procedure verificar(p_ok boolean, p_mensaje varchar2) is
  begin
    if p_ok is null or not p_ok then
      raise_application_error(-20010, p_mensaje);
    end if;
  end;
begin
  savepoint inicio_prueba;

  v_resultado := jon_buscar_cliente('o''CONNOR');
  fetch v_resultado into v_id, v_nombre;
  verificar(v_resultado%found and v_id = 3, 'Busqueda con apostrofe incorrecta.');
  fetch v_resultado into v_id, v_nombre;
  verificar(v_resultado%notfound, 'La busqueda devolvio filas adicionales.');
  close v_resultado;

  v_resultado := jon_buscar_cliente('%_');
  fetch v_resultado into v_id, v_nombre;
  verificar(v_resultado%notfound, 'La busqueda interpreto comodines.');
  close v_resultado;

  select count(*) into v_filas from user_tab_columns
  where table_name = 'JON_PEDIDOS_PUBLICOS' and column_name = 'CORREO';
  verificar(v_filas = 0, 'La vista expone el correo.');

  begin
    jon_eliminar_borrador(101);
    raise_application_error(-20011, 'Se permitio borrar un pedido pagado.');
  exception
    when others then
      if sqlcode <> -20004 then raise; end if;
  end;

  update jon_pedidos set total = 45 where pedido_id = 104;
  select count(*) into v_filas from jon_auditoria
  where pedido_id = 104 and accion = 'UPDATE'
    and total_anterior = 40 and total_nuevo = 45;
  verificar(v_filas = 1, 'No se registro la actualizacion.');

  jon_eliminar_borrador(104);
  select count(*) into v_filas from jon_pedidos where pedido_id = 104;
  verificar(v_filas = 0, 'El borrador sigue presente.');

  select count(*) into v_filas from jon_auditoria
  where pedido_id = 104 and accion = 'DELETE'
    and estado_anterior = 'BORRADOR' and estado_nuevo is null and total_anterior = 45;
  verificar(v_filas = 1, 'El trigger no registro el borrado.');

  rollback to inicio_prueba;
  select count(*) into v_filas from jon_pedidos where pedido_id = 104 and total = 40;
  verificar(v_filas = 1, 'ROLLBACK no restauro el pedido.');
  select count(*) into v_filas from jon_auditoria where pedido_id = 104;
  verificar(v_filas = 0, 'ROLLBACK no revirtio la auditoria.');
  dbms_output.put_line('OK: busqueda, privacidad, borrado, auditoria y rollback.');
end;
/
