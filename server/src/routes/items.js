import { Router } from 'express';
import {
  getItems,
  getItemById,
  createItem,
  updateItem,
  deleteItem,
  extractUrlMetadata,
} from '../controllers/itemController.js';
import {
  createItemSchema,
  updateItemSchema,
  queryParamsSchema,
  metadataUrlSchema,
  validateBody,
  validateQuery,
} from '../validators/itemValidator.js';
import { requireAuth } from '../middlewares/auth.js';

const router = Router();

// Extract URL metadata for AddItemModal auto-fill (works for both guests and signed-in users)
router.post('/metadata', validateBody(metadataUrlSchema), extractUrlMetadata);

// Protect all item CRUD routes with authentication
router.use(requireAuth);

// List items with filters, sorting, and search
router.get('/', validateQuery(queryParamsSchema), getItems);

// Retrieve single item
router.get('/:id', getItemById);

// Create item
router.post('/', validateBody(createItemSchema), createItem);

// Update item (supports PATCH & PUT)
router.patch('/:id', validateBody(updateItemSchema), updateItem);
router.put('/:id', validateBody(updateItemSchema), updateItem);

// Delete item
router.delete('/:id', deleteItem);

export default router;
