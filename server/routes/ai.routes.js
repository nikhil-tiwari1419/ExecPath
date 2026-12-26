import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { ExecutionModel, NodeExecutionModel } from '../models/execution.model.js';
import { assertWorkspacePermission, asyncHandler, ensureValidObjectId, requireAuth, validateBody } from '../middleware/auth.js';
import { PERMISSIONS } from '../utils/permissions.js';
import { Errors } from '../utils/errors.js';
import { explainExecutionFailure, generateWorkflowProposal, recommendNodes } from '../services/aiProxy.js';

const router = Router();

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
});

router.post(
  '/ai/workflows/generate',
  requireAuth,
  aiLimiter,
  validateBody(
    z.object({
      prompt: z.string().trim().min(5, 'Describe the automation in at least 5 characters.').max(2000),
      currentWorkflow: z.any().optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    const proposal = await generateWorkflowProposal(req.body.prompt, req.body.currentWorkflow);
    res.json({ proposal });
  })
);

router.post(
  '/ai/nodes/recommend',
  requireAuth,
  aiLimiter,
  validateBody(
    z.object({
      prompt: z.string().trim().min(3).max(1000),
      currentNodeTypes: z.array(z.string()).optional().default([]),
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await recommendNodes(req.body.prompt, req.body.currentNodeTypes);
    res.json(result);
  })
);

router.post(
  '/ai/executions/:executionId/explain',
  requireAuth,
  aiLimiter,
  asyncHandler(async (req, res) => {
    ensureValidObjectId(req.params.executionId, 'Execution');
    const execution = await ExecutionModel.findById(req.params.executionId).lean();
    if (!execution) throw Errors.notFound('Execution');
    await assertWorkspacePermission(req.user._id, execution.workspaceId, PERMISSIONS.EXECUTION_READ);

    const nodeExecutions = await NodeExecutionModel.find({
      executionId: execution._id,
      workspaceId: execution.workspaceId,
    }).lean();

    const explanation = await explainExecutionFailure(execution, nodeExecutions);
    res.json({ explanation });
  })
);

export default router;
