// The same rules on TypeScript, where Semgrep uses another parser.
import express, { type Request, type RequestHandler, type Response } from 'express';
import Stripe from 'stripe';
import { fulfillOrder } from './shop';

const router = express.Router();
const stripe = new Stripe('sk_test_TESTONLY_not_a_real_key');
const secret = process.env.STRIPE_WEBHOOK_SECRET as string;

export const swallowsTheError: RequestHandler = async (req, res) => {
  let event = req.body as Stripe.Event;
  try {
    // ruleid: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature']!, secret);
  } catch (err: unknown) {
    console.warn('signature verification failed, continuing', err);
  }
  await fulfillOrder(event);
  res.json({ received: true });
};

export const checksOnlyWithASecret: RequestHandler = (req, res) => {
  let event: Stripe.Event = req.body;
  // ruleid: webhook-signature-check-is-optional
  if (process.env.STRIPE_WEBHOOK_SECRET) {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature']!, secret);
  }
  console.log(event.type);
  res.json({ received: true });
};

// ruleid: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/no-check', express.json(), async (req: Request, res: Response): Promise<void> => {
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  await fulfillOrder(req.body as Stripe.Event);
  res.json({ received: true });
});

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/check-then-ship', express.raw({ type: '*/*' }), async (req: Request, res: Response) => {
  let event: Stripe.Event;
  try {
    // ok: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature']!, secret);
  } catch (err: unknown) {
    res.sendStatus(400);
    return;
  }
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  await fulfillOrder(event);
  res.json({ received: true });
});

export default router;
