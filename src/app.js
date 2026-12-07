const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const { createCorsOriginPolicy } = require('./config/cors');
const healthRoutes = require('./routes/health.routes');
const { authRoutes } = require('./routes/auth.routes');
const { patientRoutes } = require('./routes/patient.routes');
const { medicineRoutes } = require('./routes/medicine.routes');
const { doseScheduleRoutes } = require('./routes/dose-schedule.routes');
const { doseLogRoutes } = require('./routes/dose-log.routes');
const { prescriptionRoutes } = require('./routes/prescription.routes');
const { pharmacyRoutes } = require('./routes/pharmacy.routes');
const { communityRoutes } = require('./routes/community.routes');
const { reportRoutes } = require('./routes/report.routes');
const {
  createHealthAssistantRouter,
} = require('./routes/health-assistant.routes');
const { createAdminRouter } = require('./routes/admin.routes');
const notFound = require('./middleware/not-found.middleware');
const errorHandler = require('./middleware/error.middleware');

const app = express();

app.disable('x-powered-by');

app.use(helmet());
app.use(cors({ origin: createCorsOriginPolicy() }));
app.use(express.json({ limit: '100kb' }));

app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/medicines', medicineRoutes);
app.use('/api/dose-schedules', doseLogRoutes);
app.use('/api/dose-schedules', doseScheduleRoutes);
app.use('/api/prescriptions', prescriptionRoutes);
app.use('/api/pharmacies', pharmacyRoutes);
app.use('/api/pharmacy-discovery', require('./routes/pharmacy-discovery.routes'));
app.use('/api/community', communityRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/ai/health-assistant', createHealthAssistantRouter());
app.use('/api/admin', createAdminRouter());
app.use('/api/graphql', require('./routes/graphql.routes').createGraphqlRouter());
app.use('/api/notifications/device', require('./routes/notification-device.routes').createNotificationDeviceRouter());

app.use(notFound);
app.use(errorHandler);

module.exports = app;
