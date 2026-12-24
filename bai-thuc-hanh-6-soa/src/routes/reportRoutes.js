const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');

router.get('/reports/overview', reportController.getOverviewReport);
router.get('/reports/products', reportController.getProductReport);
router.get('/reports/orders', reportController.getOrderReport);

router.post('/internal/sync/products', reportController.syncProduct);
router.post('/internal/sync/orders', reportController.syncOrder);

module.exports = router;
