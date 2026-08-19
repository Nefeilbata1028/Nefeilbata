// Render 部署版同步后端：单一 JSON 文件存储 + GET/PUT 接口 + CORS + health 检查
// 部署到 Render 后通过环境变量 PORT 监听
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
// Render 文件系统是临时的，每次重启会丢失。这里用 /tmp 目录持久化（仍会重启丢失，仅作演示）
// 真正长期保存数据建议升级到 Render 的 PostgreSQL 或 Redis（免费层都有）
const DATA_DIR = process.env.DATA_DIR || (process.env.RENDER ? '/data' : __dirname);
const DATA_FILE = path.join(DATA_DIR, 'sync-data.json');

// 确保目录存在
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}

// 初始化数据文件
function initFile() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({
      records: [],
      projects: ['摩托艇', '法拉利', '小黄鸭'],
      coach: '',
      lastUpdate: 0
    }));
  }
}
initFile();

function readData() {
  try {
    initFile();
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (e) {
    return { records: [], projects: [], coach: '', lastUpdate: 0 };
  }
}

function writeData(d) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2));
  } catch (e) {
    console.error('writeData error:', e.message);
  }
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS, DELETE',
  'Access-Control-Allow-Headers': 'Content-Type'
};

const server = http.createServer((req, res) => {
  // CORS 预检
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;

  // 健康检查（Render 用于检测服务存活）
  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'water-sync', time: Date.now() }));
    return;
  }

  // 静态文件：根路径返回 index.html
  if (pathname === '/' || pathname === '/index.html') {
    try {
      const data = fs.readFileSync(path.join(__dirname, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
      return;
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('index.html not found');
      return;
    }
  }

  // 同步接口
  if (pathname === '/api/sync') {
    if (req.method === 'GET') {
      const data = readData();
      res.writeHead(200, { 'Content-Type': 'application/json', ...CORS });
      res.end(JSON.stringify(data));
      return;
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      let body = '';
      req.on('data', c => { body += c; if (body.length > 1024 * 1024) req.destroy(); });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          // 服务端打时间戳，防止客户端时钟乱
          parsed.lastUpdate = Date.now();
          writeData(parsed);
          res.writeHead(200, { 'Content-Type': 'application/json', ...CORS });
          res.end(JSON.stringify({ ok: true, lastUpdate: parsed.lastUpdate }));
        } catch (e) {
          res.writeHead(400, { 'Content-Type': 'application/json', ...CORS });
          res.end(JSON.stringify({ ok: false, error: e.message }));
        }
      });
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain', ...CORS });
  res.end('Not Found');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Sync server running on port ${PORT}`);
  console.log(`  Health: http://localhost:${PORT}/health`);
  console.log(`  API:    http://localhost:${PORT}/api/sync`);
});
