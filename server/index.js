import app from './src/app.js'
import config from './config/config.js'
import connectDb from './config/db.js'

const PORT = config.PORT
async function StartServer() {
    try {
        await connectDb()
        app.listen(PORT, ()=>{
            console.log(`Server is running on ${PORT} http://localost:5000`)
        })

    } catch (error) {
        console.log("error in starting the server")
    }
}

StartServer();
