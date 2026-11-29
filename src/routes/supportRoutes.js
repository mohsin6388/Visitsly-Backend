const express = require('express');
const { z } = require('zod');
const router = express.Router();
const authenticate = require('../middlewares/auth');
const validate = require('../middlewares/validate');
const c = require('../controllers/supportController');
const { CATEGORIES, PRIORITIES } = require('../models/SupportTicket');

const id = z.string().regex(/^[a-f\d]{24}$/i);
const schemas = {
  create: z.object({
    body: z.object({
      subject: z.string().trim().min(3, 'Enter a short subject').max(200),
      category: z.enum(CATEGORIES).default('other'),
      priority: z.enum(PRIORITIES).optional(),
      message: z.string().trim().min(5, 'Please describe the problem').max(5000),
    }),
  }),
  reply: z.object({ params: z.object({ id }), body: z.object({ message: z.string().trim().min(1, 'Write a message').max(5000) }) }),
  close: z.object({ params: z.object({ id }), body: z.object({ rating: z.number().int().min(1).max(5).optional() }) }),
};

// Customer app: raise and follow support tickets (works even when a plan has lapsed).
router.use(authenticate);
router.get('/tickets', c.list);
router.get('/unread', c.unread);
router.post('/tickets', validate(schemas.create), c.create);
router.get('/tickets/:id', c.get);
router.post('/tickets/:id/reply', validate(schemas.reply), c.reply);
router.post('/tickets/:id/close', validate(schemas.close), c.close);

module.exports = router;
