// api/analyze.js — Vercel Serverless Function
// A API Key fica APENAS aqui no servidor. O usuário nunca vê.

const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";

const SYSTEM_PROMPT = `Você é um especialista em vendas consultivas e análise de performance comercial com 20 anos de experiência. Analise calls de vendas com precisão cirúrgica e responda APENAS em JSON válido, sem markdown, sem texto fora do JSON.`;

async function callClaude(prompt) {
  const res = await fetch(ANTHROPIC_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.content.find((b) => b.type === "text")?.text || "";
}

function parseJSON(raw) {
  const clean = raw.replace(/```json|```/g, "").trim();
  try {
    return JSON.parse(clean);
  } catch {
    const match = clean.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error("Resposta inválida da IA");
  }
}

export default async function handler(req, res) {
  // CORS
  res.setHeader("Access-Control-Allow-Origin", process.env.FRONTEND_URL || "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Método não permitido" });

  const { callText, clientName, productName } = req.body;
  if (!callText?.trim()) return res.status(400).json({ error: "Transcrição obrigatória" });

  try {
    // ─── 1. Análise da Call ───────────────────────────────────────────────
    const analysisRaw = await callClaude(
      `Analise esta call de vendas e retorne um JSON com exatamente esta estrutura:
{
  "resumo": "string com resumo executivo da call em 3-4 frases",
  "perfil_cliente": {
    "nome": "${clientName || "Cliente"}",
    "produto_interesse": "${productName || "produto"}",
    "perfil_comportamental": "string descrevendo o perfil",
    "nivel_interesse": "alto|medio|baixo",
    "poder_decisao": "decisor|influenciador|usuario"
  },
  "objecoes": [
    {"objecao": "string", "tipo": "preco|prazo|confianca|necessidade|concorrente", "intensidade": "alta|media|baixa"}
  ],
  "pontos_fortes": ["até 4 pontos fortes do vendedor"],
  "erros": ["até 4 erros cometidos"],
  "oportunidades_perdidas": ["até 3 oportunidades perdidas"],
  "sugestoes": ["até 4 sugestões práticas"],
  "frases_fechamento": ["3 frases poderosas para fechamento adaptadas ao contexto"],
  "nota": number entre 0 e 100,
  "estagio": "interessado|indeciso|travado|quase_fechando",
  "tom_recomendado": "consultivo|direto|emocional|racional"
}

Transcrição:
${callText}`
    );
    const analysis = parseJSON(analysisRaw);

    // ─── 2. Sequência de Follow-up ────────────────────────────────────────
    const followupRaw = await callClaude(
      `Gere uma sequência estratégica de follow-up para esta negociação. Retorne APENAS JSON válido:
{
  "sequencia": [
    {
      "dia": number,
      "titulo": "string curto",
      "objetivo": "string com objetivo desta mensagem",
      "whatsapp": "mensagem completa para WhatsApp com *negrito* e emojis estratégicos, personalizada para ${clientName || "o cliente"}",
      "email": {
        "assunto": "string com assunto do email",
        "corpo": "string com corpo completo do email profissional"
      }
    }
  ]
}

Contexto:
- Cliente: ${clientName || "Cliente"}
- Produto: ${productName || "produto"}
- Estágio: ${analysis.estagio}
- Objeções: ${analysis.objecoes?.map((o) => o.objecao).join(", ") || "não identificadas"}
- Tom: ${analysis.tom_recomendado}

Gere 3 a 5 mensagens com propósitos diferentes (reforço de valor, quebra de objeção, prova social, urgência, fechamento). Intervalos realistas: dia 1, 3, 6, 10, 15.`
    );
    const followups = parseJSON(followupRaw);

    return res.status(200).json({ analysis, followups });
  } catch (err) {
    console.error("Erro na análise:", err);
    return res.status(500).json({ error: err.message || "Erro interno" });
  }
}
