require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const reportRoutes = require('./routes/reportRoutes');
const { startEventConsumer } = require('./consumers/eventConsumer');

const app = express();
app.use(cors());
app.use(express.json());

// Phục vụ giao diện Web Dashboard tại http://localhost:8084
app.use(express.static(path.join(__dirname, '../public')));

app.get('/health', (req, res) => {
  res.json({
    service: 'reporting-service',
    status: 'UP',
    port: process.env.PORT || 8084,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/v1', reportRoutes);

const PORT = process.env.PORT || 8084;
app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`Reporting Service (SOA) + Web UI tại: http://localhost:${PORT}`);
  console.log(`====================================================`);
  startEventConsumer().catch((err) => {
    console.error('[RabbitMQ] Không thể kết nối broker:', err.message);
  });
});
