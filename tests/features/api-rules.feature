@api
Feature: What the API rules let an app do
  As the developer of an app on the back end
  I want the collections' API rules to let each account do what it may, and nothing more
  So that the app's data is safe from those who may not see or change it

  Scenario: A visitor reads only the published posts
    Then a visitor should see 4 records of "posts"
    And a visitor should see 3 records of "categories"
    And a visitor should be able to read the record with "Getting started" in "posts"
    And a visitor should not be able to read the record with "An unfinished guide" in "posts"

  Scenario: A member reads every post
    Then the "member" user should see 6 records of "posts"
    And the "member" user should be able to read the record with "An unfinished guide" in "posts"

  Scenario: A visitor may not add a post
    When a visitor creates a record in "posts" through the API with:
      | title  | Webship test from a visitor |
      | status | draft                       |
    Then the API should refuse it with 400 "Failed to create record."
    And a visitor should see 4 records of "posts"

  Scenario: A member adds a post, but may not change it
    When the "member" user creates a record in "posts" through the API with:
      | title  | Webship test from the API |
      | status | draft                     |
    Then the API should accept it
    And the "member" user should see 7 records of "posts"
    When the "member" user changes the record with "Webship test from the API" in "posts" through the API with:
      | title | Webship test changed by a member |
    Then the API should refuse it with 403 "Only superusers can perform this action."

  Scenario: A member may not add a category
    When the "member" user creates a record in "categories" through the API with:
      | name | Webship test category |
    Then the API should refuse it with 403
