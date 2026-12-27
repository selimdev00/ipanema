// One resource map for Nest, browser requests and the OpenAPI contract.
// The operation is also the existing per-company rate-limit bucket.
const business = 'businesses/:biz'
const bookings = business + '/bookings'
const booking = bookings + '/:id'
const subscriptions = business + '/subscriptions'
const halls = business + '/halls'
export const routes = {
  me: ['GET', 'session', 'me', 200],
  login: ['POST', 'session', 'login', 201],
  logout: ['DELETE', 'session', 'logout', 204],
  mine: ['GET', 'me/bookings', 'mine', 200],
  create: ['POST', 'businesses', 'create', 201],
  calendar: ['GET', business + '/calendar', 'calendar', 200],
  preview: ['POST', business + '/quotes', 'preview', 200],
  details: ['GET', business + '/settings', 'details', 200],
  report: ['GET', business + '/reports/summary', 'report', 200],
  book: ['POST', bookings, 'book', 201],
  booking: ['GET', booking, 'booking', 200],
  move: ['PATCH', booking, 'book', 200],
  cancel: ['DELETE', booking, 'change', 200],
  status: ['PUT', booking + '/status', 'change', 200],
  payment: ['POST', booking + '/payments', 'change', 201, 'paid'],
  refund: ['POST', booking + '/refunds', 'change', 201, 'refunded'],
  site: ['POST', business + '/locations', 'admin', 201, 'site'],
  hall: ['POST', halls, 'admin', 201, 'hall'],
  editHall: ['PUT', halls + '/:id', 'admin', 200, 'hall'],
  promo: ['POST', business + '/promotions', 'admin', 200, 'createPromo'],
  editSite: ['PUT', business + '/locations/:id', 'admin', 200, 'editSite'],
  deleteSite: ['DELETE', business + '/locations/:id', 'admin', 200, 'deleteSite'],
  editPromo: ['PUT', business + '/promotions/:id', 'admin', 200, 'editPromo'],
  deletePromo: ['DELETE', business + '/promotions/:id', 'admin', 200, 'deletePromo'],
  archiveHall: ['PATCH', halls + '/:id', 'admin', 200, 'archiveHall'],
  archiveSubscription: ['PATCH', subscriptions + '/:id', 'admin', 200, 'archiveSubscription'],
  policy: ['PUT', business + '/policy', 'policy', 200],
  hooks: ['PUT', business + '/webhook-settings', 'admin', 200, 'hooks'],
  retry: ['POST', business + '/events/:id/retries', 'admin', 202, 'retry'],
  subscription: ['POST', subscriptions, 'subscription', 201],
  editSubscription: ['PUT', subscriptions + '/:id', 'subscription', 200],
  incoming: ['POST', business + '/webhook-events', 'incoming', 200],
} as const
export type Endpoint = keyof typeof routes
export const streamPath = business + '/calendar/stream'
