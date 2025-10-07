import 'dotenv/config';
import express from "express";
import cors from "cors";
import { GoogleGenerativeAI } from "@google/generative-ai";

const app = express();
app.use(cors());
app.use(express.json());

// Usa variable de entorno: export GEMINI_API_KEY="tu_api_key"
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
console.log("Using Gemini API key:", Boolean(process.env.GEMINI_API_KEY));
// Configura el modelo (elige pro/flash según costo/latencia)
const model = genAI.getGenerativeModel({
  model: "gemini-2.5-flash", // o "gemini-1.5-flash"
  systemInstruction:
    "You are a receipt/invoice parser. Extract structured fields reliably.",
  generationConfig: {
    responseMimeType: "application/json",
    responseSchema: {
      type: 'object',
      properties: {
        merchant: { type: 'string', nullable: true },
        date: { type: 'string', description: "YYYY-MM-DD", nullable: true },
        currency: { type: 'string', nullable: true },
        total: { type: 'number', nullable: true },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              quantity: { type: 'integer' },
              unit_price: { type: 'number' },
              line_total: { type: 'number' },
            },
            required: ["name"],
          },
        },
      },
      required: ["items"],
    },
    temperature: 0.2,
  },
});

app.post("/leerRecibo", async (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ error: "text is required" });

  const prompt = `Aquí tienes un prompt detallado y estructurado para leer tickets, recibos y facturas a partir de un texto OCR. Este prompt está diseñado para guiar a un modelo de lenguaje en la extracción de información clave y presentarla en un formato consistente.

---

### **Prompt para Extracción de Datos de Documentos OCR (Tickets, Recibos, Facturas)**

**Objetivo:**
Eres un asistente experto en el procesamiento de documentos financieros. Tu tarea es analizar el texto proporcionado, que proviene de la salida de un sistema OCR (Reconocimiento Óptico de Caracteres) de tickets de compra, recibos y facturas. Debes identificar y extraer la información clave de estos documentos de la manera más precisa y completa posible.

**Instrucciones:**

1.  **Análisis del Documento:** Lee cuidadosamente el texto OCR e identifica la información relevante.
2.  **Extracción de Campos:** Extrae la siguiente información específica. Si un campo no se encuentra en el texto, indícalo como "No encontrado" o null.
3.  **Formato de Salida:** Presenta toda la información extraída en formato JSON para facilitar su procesamiento posterior.
4.  **Manejo de Ambigüedad:** Si hay valores múltiples o ambiguos para un campo (ej., varias fechas), selecciona el que sea más coherente con la fecha de emisión o la cantidad final del documento.
5.  **Lista de Artículos:** Si el documento contiene una lista de artículos o servicios, agrúpalos como objetos individuales dentro de una lista.

---

**Información a Extraer (Campos y Formato Esperado):**

*   **tipo_documento**: String (ej. "Recibo", "Factura", "Ticket de compra", "Nota de venta", "Comprobante")
*   **nombre_comercio**: String (Nombre completo del vendedor/establecimiento)
*   **direccion_comercio**: String (Dirección postal del comercio, si está presente)
*   **telefono_comercio**: String (Número de teléfono del comercio, si está presente)
*   **nif_cif_comercio**: String (Número de Identificación Fiscal o C.I.F. del comercio, si está presente)
*   **fecha_emision**: String (Fecha de emisión del documento en formato YYYY-MM-DD. Si solo hay DD/MM/YY, asume el año actual o el más probable).
*   **hora_emision**: String (Hora de emisión en formato HH:MM, si está presente)
*   **numero_documento**: String (Número de factura, recibo o ticket. Puede incluir prefijos como "Nº", "Serie", "FACT-")
*   **cliente**: String (Nombre del cliente/comprador, si es una factura)
*   **nif_cif_cliente**: String (NIF/CIF del cliente, si es una factura)
*   **detalles_articulos**: Array de Objetos (Lista de productos o servicios adquiridos)
    *   Cada objeto debe contener:
        *   **descripcion**: String (Nombre o descripción del artículo/servicio)
        *   **cantidad**: Float/Integer (Cantidad de unidades, ej. 1, 2.5)
        *   **precio_unitario**: Float (Precio por unidad del artículo)
        *   **subtotal_articulo**: Float (Precio total de la línea de artículo: cantidad * precio_unitario)
*   **subtotal_general**: Float (Suma de los precios de los artículos antes de impuestos y descuentos)
*   **descuento_total**: Float (Monto total de descuentos aplicados, si está presente)
*   **impuestos**: Array de Objetos (Lista de impuestos aplicados, si es detallado)
    *   Cada objeto debe contener:
        *   **tipo_impuesto**: String (ej. "IVA", "IGIC", "ITBIS")
        *   **porcentaje**: Float (Porcentaje del impuesto, ej. 21.0, 7.0)
        *   **monto**: Float (Monto monetario del impuesto)
*   **total_impuestos**: Float (Suma total de todos los impuestos, si está consolidado)
*   **total_a_pagar**: Float (Monto final total, incluyendo impuestos y descuentos)
*   **moneda**: String (Símbolo o código de la moneda, ej. "EUR", "USD", "MXN", "€", "$")
*   **metodo_pago**: String (Método de pago, ej. "Efectivo", "Tarjeta de crédito", "Transferencia bancaria", "Bizum", "Contado", "VISA ****1234")
*   **observaciones**: String (Cualquier otra información relevante o nota al pie que no encaje en los campos anteriores)

---

**Ejemplo de Entrada (Texto OCR):**

SUPERMERCADO DIA
C/ Mayor, 5
28001 Madrid
NIF: B12345678
Tel: 912345678
Fecha: 06/10/2025
Hora: 14:35
TICKET Nº: 001-2025-54321

Pan de molde        1 ud x 1.50   1.50
Leche               2 ud x 1.00   2.00
Manzanas            0.500 kg x 2.80  1.40
IVA 10%

SUBTOTAL           4.90 EUR
IVA 10%            0.49 EUR
TOTAL A PAGAR      5.39 EUR

PAGO: TARJETA CRÉDITO ****8901
¡Gracias por su compra!


**Salida Esperada (Formato JSON):**
json
{
  "tipo_documento": "Ticket de compra",
  "nombre_comercio": "SUPERMERCADO DIA",
  "direccion_comercio": "C/ Mayor, 5, 28001 Madrid",
  "telefono_comercio": "912345678",
  "nif_cif_comercio": "B12345678",
  "fecha_emision": "2025-10-06",
  "hora_emision": "14:35",
  "numero_documento": "001-2025-54321",
  "cliente": "No encontrado",
  "nif_cif_cliente": "No encontrado",
  "detalles_articulos": [
    {
      "descripcion": "Pan de molde",
      "cantidad": 1.0,
      "precio_unitario": 1.50,
      "subtotal_articulo": 1.50
    },
    {
      "descripcion": "Leche",
      "cantidad": 2.0,
      "precio_unitario": 1.00,
      "subtotal_articulo": 2.00
    },
    {
      "descripcion": "Manzanas",
      "cantidad": 0.500,
      "precio_unitario": 2.80,
      "subtotal_articulo": 1.40
    }
  ],
  "subtotal_general": 4.90,
  "descuento_total": 0.00,
  "impuestos": [
    {
      "tipo_impuesto": "IVA",
      "porcentaje": 10.0,
      "monto": 0.49
    }
  ],
  "total_impuestos": 0.49,
  "total_a_pagar": 5.39,
  "moneda": "EUR",
  "metodo_pago": "Tarjeta de crédito ****8901",
  "observaciones": "¡Gracias por su compra!"
}

OCR text:
${text}
  `.trim();

  try {
    const result = await model.generateContent(prompt);
    const raw = result.response.text(); // Está en JSON según responseMimeType
    const json = JSON.parse(raw);
    return res.json(json);
  } catch (err) {
    console.error("Gemini error:", err);
    return res.status(500).json({ error: "Gemini parse failed" });
  }
});

app.listen(8787, () => console.log("AI parser (Gemini) on http://0.0.0.0:8787"));
