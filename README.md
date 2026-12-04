# Libre de Deudas

App personal para iPhone (PWA) que ayuda a salir de deudas:

- **Deudas:** saldo, tasa mensual, cuota, día de vencimiento y cuotas restantes. Si no sabes la tasa, la app la calcula con la cuota y las cuotas que faltan.
- **Importar el informe de deudas de la CMF:** subes el CSV que descargas en [Conoce tu deuda](https://conocetudeuda.cmfchile.cl) (con ClaveÚnica) y la app propone tus deudas para revisarlas antes de guardar. Une las líneas de una misma tarjeta y, al importar un informe nuevo, actualiza los saldos en vez de duplicar.
- **Plan de pago:** compara *avalancha* (primero la tasa más alta) con *bola de nieve* (primero el saldo más chico) y con pagar solo los mínimos. Muestra cuándo terminas, cuánto pagas en intereses y el orden de pago.
- **Presupuesto:** ingresos menos gastos fijos y cuotas = cuánto puedes abonar de más.
- **Pagos y avance:** cada pago descuenta el saldo; el avance se ve en el resumen.
- **Recordatorios:** exporta los vencimientos de los próximos 12 meses al Calendario del iPhone, con avisos.
- **Seguridad:** PIN de bloqueo y respaldo cifrado.

## Privacidad y seguridad

- Los datos se guardan **solo en el teléfono** (IndexedDB). No hay servidor, cuentas, analítica ni publicidad.
- La app **no pide ni guarda claves bancarias** y no se conecta a bancos.
- **Importación:** el informe de la CMF se lee dentro del teléfono y se valida columna por columna (formato, montos, fechas, códigos) antes de mostrar nada. No se guarda el RUT ni el archivo.
- **PIN:** se guarda solo un hash PBKDF2-SHA256 (600.000 iteraciones, sal aleatoria). Tras 5 intentos fallidos hay esperas crecientes (30 s hasta 15 min) que no se saltan recargando. Es una barrera de privacidad; la protección de fondo es el bloqueo del iPhone.
- **Respaldo:** AES-GCM de 256 bits con clave derivada de tu contraseña (PBKDF2-SHA256, 600.000 iteraciones). Al restaurar, el archivo se trata como no confiable: se valida completo (esquema estricto, reglas de negocio, referencias) antes de reemplazar nada.
- **Content-Security-Policy** estricta: sin scripts ni estilos en línea, sin recursos externos.
- Toda entrada se valida con Zod y con las reglas del dominio. React escapa el texto que se muestra (protección XSS). No hay base de datos SQL ni formularios hacia un servidor, así que no aplican la inyección SQL ni CSRF.

## Arquitectura (Clean Architecture)

```
src/
  domain/          Reglas de negocio puras, sin dependencias (deudas, pagos, presupuesto, simulación de pago, fechas)
  application/     Casos de uso (servicios), puertos (interfaces), validación de entrada y errores
  infrastructure/  Adaptadores: IndexedDB (Dexie), Web Crypto, iCalendar (.ics)
  app/             Raíz de composición: conecta casos de uso con adaptadores
  shared/          Formato de montos y fechas para Chile (es-CL)
  ui/              Interfaz React: pantallas, componentes y adaptadores del navegador
```

Las dependencias apuntan hacia adentro: `ui → application → domain` e `infrastructure → application/domain`. El dominio no conoce React, IndexedDB ni el navegador.

Supuestos del cálculo: cada mes se cargan los intereses sobre el saldo y después se paga; los montos se redondean al peso; con las estrategias, cuando una deuda se termina su cuota se suma al abono extra de la siguiente. Es una estimación, no asesoría financiera.

## Desarrollo

Requiere Node.js 22 o superior.

```bash
npm ci            # instalar dependencias exactas
npm run dev       # servidor de desarrollo
npm run check     # lint + tipos + pruebas
npm run build     # tipos + build de producción en dist/
npm run icons     # regenerar íconos desde public/favicon.svg (requiere rsvg-convert)
```

## Publicación en GitHub Pages

1. Sube el código a un repositorio de GitHub (rama `main`).
2. En el repositorio: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Cada push a `main` corre lint, tipos, pruebas y auditoría de dependencias; si todo pasa, publica en `https://<usuario>.github.io/<repositorio>/`.

En una cuenta gratuita de GitHub, Pages solo funciona con repositorios públicos. El código queda visible, pero tus datos no: viven solo en tu teléfono.

## Instalar en el iPhone

1. Abre la dirección de la app en **Safari**.
2. Toca **Compartir → Agregar a pantalla de inicio**.
3. Ábrela desde el ícono. Funciona sin internet.

Recomendado: activa el PIN en Ajustes y crea un respaldo cifrado de vez en cuando (Guardar en Archivos → iCloud Drive).
