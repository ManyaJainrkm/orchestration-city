from helpers import greet
import util


def run():
    name = util.read_name()
    message = greet(name)
    print(message)
    return shout(message)


def shout(text):
    return text.upper()
