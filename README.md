# Pub Manager — Sistema web para Pub / Bar

Aplicación web responsive para administrar un bar: dashboard, punto de venta, mesas, catálogo, inventario, caja, reservas, reportes y usuarios/roles.

## Ejecutar localmente (Windows)

1. Instalar Python 3.10 o superior.
2. Abrir CMD/PowerShell en esta carpeta.
3. Crear entorno e instalar dependencias:

```powershell
py -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

4. (Opcional) Definir contraseña de administrador:
```powershell
$env:ADMIN_PASSWORD="UnaClaveSegura123"
$env:SECRET_KEY="una-clave-larga-y-aleatoria"
```

5. Iniciar:
```powershell
python app.py
```
6. Abrir http://127.0.0.1:5000

Primer acceso predeterminado: `admin` / `admin123`. Cambiar la contraseña inicial antes de publicar.

## Publicar en Render

Este repositorio incluye `render.yaml`. En Render:
- New > Blueprint, conectar el repositorio y confirmar el blueprint.
- Completar `ADMIN_PASSWORD` con una contraseña segura.
- El disco persistente está montado en `/var/data`, donde se guarda SQLite.
- Render web service con disk persistente requiere plan que soporte disks; comprobar los costos vigentes.
- Usar HTTPS (Render lo provee) y configurar un `SECRET_KEY` estable.

## Funcionalidades

- Login de sesión con contraseña hasheada.
- Dashboard con métricas del día.
- POS: carrito, categorías, medios de pago, transacción y decremento de stock en una transacción SQL.
- Mesas: estados libre/ocupada/reservada y acceso rápido a pedido.
- Productos: crear, editar, desactivar.
- Stock: ingresos y salidas con registro histórico; alerta por stock mínimo.
- Caja: apertura/cierre y movimientos manuales.
- Reservas: crear, listar y borrar.
- Reportes: ventas agrupadas por día y medios de pago.
- Personal: usuarios y roles; gestión restringida al administrador.

## Importante / límites de esta versión

- Es una base funcional de gestión (MVP), no un sistema fiscal homologado. No genera factura electrónica AFIP/ARCA.
- La caja registra aperturas/cierres y movimientos manuales; el arqueo comparativo avanzado y cierre detallado por medio de pago pueden ampliarse.
- En mesas, esta versión marca la mesa libre al cobrar la venta; no mantiene una cuenta de mesa acumulada ni división de cuenta.
- Los roles adicionales existen, pero los permisos por módulo son aún básicos: el administrador gestiona personal y el resto accede a módulos operativos.
- No integra impresora térmica, comandera de cocina/bar, Mercado Pago API, ni sincronización offline.
- Para uso comercial real, probar flujos y hacer backups frecuentes de la base de datos.

## Estructura

```text
pub_manager/
├── app.py
├── requirements.txt
├── Procfile
├── render.yaml
└── frontend/
    ├── index.html
    ├── style.css
    └── app.js
```
