from flask import Flask

app = Flask(__name__)


@app.route("/")
def index():
    return "ok"


@app.get("/items")
def items():
    return []
