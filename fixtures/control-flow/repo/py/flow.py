def classify(items):
    result = []
    for item in items:
        if item < 0:
            result.append("neg")
        elif item == 0:
            result.append("zero")
        else:
            while item > 10:
                item -= 10
            result.append("pos")
    return result


def evens(items):
    return [x for x in items if x % 2 == 0]


def safe_div(a, b):
    try:
        return a / b
    except ZeroDivisionError:
        return None


def label(code):
    match code:
        case 200:
            return "ok"
        case 404:
            return "missing"
        case _:
            return "other"
