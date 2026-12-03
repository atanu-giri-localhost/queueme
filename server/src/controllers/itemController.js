import prisma from '../prisma.js';
import { fetchUrlMetadata } from '../utils/urlMetadata.js';

/**
 * GET /api/items
 * Retrieve all items belonging to the authenticated user with optional filtering and sorting
 */
export async function getItems(req, res, next) {
  try {
    const { type, status, priority, search, sortBy } = req.validatedQuery || {};

    const where = {
      userId: req.userId,
    };

    if (type && type !== 'all') {
      where.type = type;
    }

    if (status && status !== 'all') {
      where.status = status;
    }

    if (priority && priority !== 'all') {
      where.priority = priority;
    }

    if (search && search.trim()) {
      const trimmed = search.trim();
      const isTagSearch = trimmed.startsWith('#');
      const cleanTerm = (isTagSearch ? trimmed.slice(1) : trimmed).trim();

      if (isTagSearch) {
        if (cleanTerm) {
          where.tags = {
            has: cleanTerm,
          };
        }
      } else {
        where.AND = [
          {
            OR: [
              { title: { contains: cleanTerm, mode: 'insensitive' } },
              { creator: { contains: cleanTerm, mode: 'insensitive' } },
              { platform: { contains: cleanTerm, mode: 'insensitive' } },
              { tags: { has: cleanTerm } },
            ],
          },
        ];
      }
    }

    let orderBy = [];
    if (sortBy === 'title') {
      orderBy = [{ title: 'asc' }];
    } else if (sortBy === 'progress') {
      orderBy = [{ progress: 'desc' }, { title: 'asc' }];
    } else if (sortBy === 'priority') {
      orderBy = [{ priority: 'asc' }, { createdAt: 'desc' }];
    } else {
      orderBy = [{ addedDate: 'desc' }, { createdAt: 'desc' }];
    }

    const items = await prisma.item.findMany({
      where,
      orderBy,
    });

    res.json({
      success: true,
      count: items.length,
      data: items,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/items/:id
 * Retrieve a single item by id belonging to the authenticated user
 */
export async function getItemById(req, res, next) {
  try {
    const { id } = req.params;
    const item = await prisma.item.findFirst({
      where: {
        id,
        userId: req.userId,
      },
    });

    if (!item) {
      return res.status(404).json({
        success: false,
        error: `Item with id '${id}' not found`,
      });
    }

    res.json({
      success: true,
      data: item,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/items
 * Create a new queue item attached to the authenticated user
 */
export async function createItem(req, res, next) {
  try {
    const payload = { ...req.validatedBody, userId: req.userId };

    if (!payload.addedDate) {
      payload.addedDate = new Date().toISOString().split('T')[0];
    }

    const created = await prisma.item.create({
      data: payload,
    });

    res.status(201).json({
      success: true,
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/items/:id
 * Update an existing item belonging to the authenticated user
 */
export async function updateItem(req, res, next) {
  try {
    const { id } = req.params;

    const existing = await prisma.item.findFirst({
      where: {
        id,
        userId: req.userId,
      },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: `Item with id '${id}' not found`,
      });
    }

    const updated = await prisma.item.update({
      where: { id },
      data: req.validatedBody,
    });

    res.json({
      success: true,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/items/:id
 * Delete an item belonging to the authenticated user
 */
export async function deleteItem(req, res, next) {
  try {
    const { id } = req.params;

    const existing = await prisma.item.findFirst({
      where: {
        id,
        userId: req.userId,
      },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: `Item with id '${id}' not found`,
      });
    }

    await prisma.item.delete({
      where: { id },
    });

    res.json({
      success: true,
      message: `Item with id '${id}' deleted successfully`,
      id,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/items/metadata
 * Extracts title, cover image, creator, platform, and inferred category from a URL.
 */
export async function extractUrlMetadata(req, res, next) {
  try {
    const { url } = req.validatedBody;
    const metadata = await fetchUrlMetadata(url);

    res.json({
      success: true,
      data: metadata,
    });
  } catch (error) {
    if (
      error.message === 'URL is required' ||
      error.message === 'Invalid URL format' ||
      error.message === 'Only http and https URLs are supported' ||
      error.message === 'Local or private network URLs are not allowed'
    ) {
      return res.status(400).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
}
