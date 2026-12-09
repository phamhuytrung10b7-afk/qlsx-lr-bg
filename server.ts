import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'sunhouse-mes-server' });
});

// Cung cấp cấu hình công khai (Project URL + Anon Public Key) từ runtime Secrets/env nếu Vite chưa nhúng sẵn lúc build
app.get('/api/supabase-config', (_req, res) => {
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  const isValidUrl = url.startsWith('https://') && !url.includes('your-project-id');
  const isValidKey = anonKey.length > 20 && !anonKey.includes('your-anon-public-api-key');
  res.json({
    configured: Boolean(isValidUrl && isValidKey),
    url: isValidUrl ? url : '',
    anonKey: isValidKey ? anonKey : '',
  });
});

app.post('/api/analyze-production', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(400).json({
        error: 'Chưa cấu hình GEMINI_API_KEY trong Secrets của AI Studio.',
      });
    }

    const { kpis, recentLogs, monthlyMetrics, filterDivision, selectedYear, selectedMonth } = req.body || {};

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = `Bạn là Giám đốc Kỹ thuật Công nghiệp (IE) cao cấp của Nhà máy SUNHOUSE Bình Dương (Phân xưởng Lắp ráp Máy lọc nước RO, Bếp Gas & Bảo hành RMA).
Hãy phân tích dữ liệu sản xuất thực tế sau đây và viết báo cáo điều hành bằng tiếng Việt, định dạng Markdown rõ ràng (#, ##, ###, gạch đầu dòng -, **in đậm**):

- Bộ phận đang lọc: ${filterDivision || 'ALL'}
- Kỳ báo cáo: Tháng ${selectedMonth || 1}/${selectedYear || 2026}
- Chỉ số KPI: ${JSON.stringify(kpis || {})}
- Số liệu các tháng gần đây: ${JSON.stringify((monthlyMetrics || []).slice(0, 12))}
- Nhật ký ca gần nhất: ${JSON.stringify((recentLogs || []).slice(0, 10))}

Yêu cầu cấu trúc báo cáo:
# BÁO CÁO PHÂN TÍCH HIỆU SUẤT SẢN XUẤT DCLR
## 1. Đánh giá tổng quan & Năng suất lao động (NSLĐ)
## 2. Phát hiện điểm nghẽn (Bottleneck) & Biến động nhân sự
## 3. Đề xuất cân bằng chuyền & Cải tiến định mức 9.03 SP/công
## 4. Kế hoạch hành động ưu tiên cho tuần tới`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
    });

    const text = response.text || 'Không nhận được nội dung phân tích từ mô hình.';
    res.json({ analysis: text });
  } catch (err: any) {
    console.error('Gemini API error:', err);
    res.status(500).json({
      error: err?.message || 'Lỗi kết nối Gemini API trên máy chủ.',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sunhouse MES server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
