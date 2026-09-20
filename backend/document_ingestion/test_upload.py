import requests

url = 'http://localhost:8000/api/upload'
files = {'file': ('test.txt', 'This is a test document. CS 18000 Homework 2 is due September 20.', 'text/plain')}
response = requests.post(url, files=files)
print(response.status_code)
print(response.json())
