# Brújula SQL

[Abrir el laboratorio privado SQLite](https://brujula-sql.jon-contabilidad.workers.dev/) · La versión móvil tiene su propia base persistente de prácticas en Cloudflare. Requiere una clave privada con acceso completo al laboratorio. Pulsa Salir cuando termines. Usa sintaxis SQLite. Oracle y PL/SQL siguen disponibles con Web.cmd en Windows.

Para publicar otra instancia, ejecuta pnpm run build:cloud y configura LAB_KEY como secreto de Cloudflare de 24 bytes aleatorios en hexadecimal minúsculo. Publica con wrangler deploy --keep-vars. El acceso se bloquea si falta la clave. Nunca guardes esa clave en el repositorio.

Consola local de Oracle con editor SQL, gestión de tablas y triggers, auditoría y pruebas de navegador.

Creé este laboratorio para trabajar con Oracle desde una interfaz React y probar cómo se comportan los datos cuando dos personas editan una fila o cuando se revierte una operación.

![Consulta de pedidos por estado en Oracle con estadísticas y el trigger de auditoría desplegado](.github/consulta.png)

## Reproduce la consulta

```sql
SELECT estado, COUNT(*) AS pedidos,
       SUM(total) AS importe, ROUND(AVG(total), 2) AS promedio
FROM jon_pedidos
GROUP BY estado
ORDER BY importe DESC;
```

Con los [datos de ejemplo](sql/datos.sql), los cuatro pedidos pagados suman 640 y promedian 160. El borrador y el pedido cancelado aparecen en grupos independientes.

## Cómo se protegen las ediciones

- La [API Node.js](api.js) comprueba la fila y su versión mediante `ROWID` y `ORA_ROWSCN` antes de aplicar un cambio desde la cuadrícula.
- El [procedimiento de borrado](sql/esquema.sql) solo elimina borradores. El trigger registra cambios y eliminaciones dentro de la misma transacción. Las [pruebas PL/SQL](sql/pruebas.sql) comprueban que `ROLLBACK` también revierte la auditoría.
- La [prueba en Edge](verificar-web.mjs) crea una tabla temporal, modifica registros, gestiona un trigger y comprueba el menú móvil.

El editor ejecuta instrucciones con los permisos del propietario del esquema. Úsalo en un laboratorio local con datos ficticios.

## Ejecutar en Windows

Con Docker en ejecución, copia `.env.example` a `.env` y rellena las dos contraseñas con valores distintos. El archivo local está excluido de Git. El puerto de Oracle queda accesible solo desde esta PC.

```powershell
Copy-Item .env.example .env
docker compose up -d --wait
docker compose exec -w /lab oracle sqlplus -L JON_LAB@//localhost:1521/FREEPDB1 @instalar.sql
```

SQL*Plus solicita la contraseña de `JON_LAB`. Ejecuta la instalación una sola vez en un esquema vacío. Oracle confirma implícitamente las sentencias DDL, así que un fallo de instalación puede dejar objetos creados. También puedes usar una instancia de Oracle Database 23ai existente con un esquema vacío llamado `JON_LAB`, cuota de almacenamiento y permisos de conexión y creación de tablas, vistas, procedimientos y triggers. Desde la carpeta `sql`, abre los scripts en SQL*Plus o SQLcl.

## Prácticas

| Script | Práctica |
| --- | --- |
| `consultas.sql` | CTE, `LAG`, ranking con empates, sumas acumuladas y búsqueda con variables bind |
| `administracion.sql` | Esquema, restricciones, índice compuesto y plan de ejecución |
| `pruebas.sql` | Borrar un borrador, bloquear el borrado de un pagado, auditar cambios y deshacer la transacción |

```powershell
docker compose exec -w /lab oracle sqlplus -L JON_LAB@//localhost:1521/FREEPDB1 @consultas.sql
docker compose exec -w /lab oracle sqlplus -L JON_LAB@//localhost:1521/FREEPDB1 @administracion.sql
docker compose exec -w /lab oracle sqlplus -L JON_LAB@//localhost:1521/FREEPDB1 @pruebas.sql
```

Los totales pagados de enero, febrero y marzo son 120, 270 y 250. La diferencia compara los meses con ventas registradas. El ranking muestra los dos primeros puestos de cada mes e incluye empates. En un conjunto tan pequeño, el optimizador puede preferir una lectura completa de la tabla.

## Protección de datos

- La búsqueda usa SQL estático y parámetros PL/SQL. Las pruebas comprueban que los apóstrofes y comodines se manejan como texto.
- La vista de solo lectura omite el correo y la función de búsqueda devuelve únicamente identificador y nombre. Para una cuenta lectora, concede `SELECT` sobre `JON_LAB.JON_PEDIDOS_PUBLICOS` y `EXECUTE` sobre `JON_LAB.JON_BUSCAR_CLIENTE`. Reserva `EXECUTE` sobre `JON_LAB.JON_ELIMINAR_BORRADOR` para cuentas operadoras. Otorga privilegios sobre estos objetos a cuentas dedicadas y limita el acceso al esquema dueño.
- El borrado se limita a un identificador y al estado `BORRADOR` en una sola sentencia. El operador controla `COMMIT` o `ROLLBACK`.
- El trigger guarda el usuario de sesión y los cambios de estado e importe. La auditoría pertenece a la misma transacción y se revierte junto con ella.

[Referencia de Oracle sobre SQL y PL/SQL](https://docs.oracle.com/en/database/oracle/oracle-database/19/lnpls/database-pl-sql-language-reference.pdf) · [Imagen de Oracle Free utilizada](https://github.com/gvenzl/oci-oracle-free)

## Acceso con WSL 2 y Ubuntu 24.04

En la PC configurada, abre **Consultar.cmd** para iniciar Docker, levantar Oracle y entrar en SQL*Plus. Usa la contraseña de JON_LAB indicada por APP_USER_PASSWORD en el archivo local .env. La primera ejecución de Ubuntu puede pedir crear un usuario Linux.

En SQL*Plus puedes ejecutar los siguientes comandos sobre la base ya instalada.

```sql
@consultas.sql
@pruebas.sql
select * from jon_pedidos_publicos order by pedido_id;
exit
```

Para detener el servicio desde PowerShell en esta carpeta y conservar el volumen de datos, ejecuta `wsl -d Ubuntu-24.04 -u root -- docker compose stop`.

## Aplicación React y API

En esta PC abre **Web.cmd**. Inicia el laboratorio en Ubuntu 24.04 y abre la web local en el navegador. Mantén las ventanas de servicio abiertas mientras trabajas. En una instalación nueva usa Node 24, pnpm 11, ejecuta `pnpm install --frozen-lockfile` y `pnpm build` y completa primero la instalación del esquema indicada arriba.

El servidor escucha en 127.0.0.1:3417. El archivo privado .web-url contiene el acceso de la sesión. Se genera al iniciar la API y el navegador retira la clave de la barra de direcciones. Si vuelves a abrir una pestaña sin sesión, usa Web.cmd.

El editor da permisos de propietario JON_LAB. Ejecuta una sentencia SQL o un bloque PL/SQL por petición. Las escrituras se confirman al terminar y el DDL de Oracle puede confirmar cambios de forma implícita. El editor permite ejecutar DELETE directamente. El botón de borrado de JON_PEDIDOS usa el procedimiento que exige estado BORRADOR.

El explorador muestra hasta 200 filas. El filtro actúa sobre esas filas. Para buscar en toda la tabla usa WHERE en el editor. Las acciones de tabla y trigger preparan una sentencia editable. Revisa el texto antes de pulsar Ejecutar. Los cambios de celdas admiten texto, números y fechas en tablas ordinarias con ROWID.

La API usa POST con JSON y autorización Bearer local. Sus rutas son /api/catalog, /api/table, /api/row, /api/source y /api/sql.

### Prueba de navegador

Con el laboratorio instalado, el servicio local activo y Microsoft Edge disponible, ejecuta `node verificar-web.mjs`. La prueba crea una tabla de nombre temporal y su trigger, verifica cambios desde la interfaz, comprueba la búsqueda en el menú móvil y elimina sus objetos. Requiere el trigger de auditoría del esquema original.

---

[Jonathan Cabrera](https://github.com/Jonathan-stack-eng) · [LinkedIn](https://www.linkedin.com/in/jonathan-cabrera-16b753243/)
