import express from 'express'
import userRouter from '../routes/user.routes.js'

const app = express()
app.use(express.json())
//routes
app.use('/user', userRouter)

app.use('/', (_req, res) => {
    res.send("the ExecPath server is running")
});

export default app
