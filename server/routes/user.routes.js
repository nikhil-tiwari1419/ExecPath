import express from 'express'
import { registerUser } from '../controller/userAuth.controller.js';

const  userRouter = express.Router();
userRouter.post('/register', registerUser)
export default userRouter;
